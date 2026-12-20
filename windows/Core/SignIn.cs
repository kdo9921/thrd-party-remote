using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text.Json.Nodes;

namespace ThrRemote;

internal sealed class SignIn
{
    internal const string Issuer = "https://auth.openai.com", Resource = "https://api.openai.com/v1";
    internal const string Permission = "chatgpt.tokens.use.direct";
    const string Registration = "dynamic_agent_client";
    internal static Exception Auth() => new ApplicationException(Text("ChatGPT 인증을 확인하지 못했습니다. 다시 로그인해 주세요.",
        "Could not verify your ChatGPT sign-in. Sign in again."));

    static string Random() => System.Buffers.Text.Base64Url.EncodeToString(RandomNumberGenerator.GetBytes(32));
    internal readonly string State = Random(), Nonce = Random(), Verifier = Random();
    public static void Browse(string url) => Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
    string Authorize(string redirect, string host, string? client, string? hint)
    {
        var query = new Dictionary<string, string>
        {
            ["client_id"] = client ?? Registration, ["ext_agent_host_id"] = host, ["redirect_uri"] = redirect,
            ["resource"] = Resource, ["response_type"] = "code", ["state"] = State, ["nonce"] = Nonce,
            ["scope"] = "openid profile email offline_access resource.invoke " + Permission,
            ["code_challenge_method"] = "S256",
            ["code_challenge"] = System.Buffers.Text.Base64Url.EncodeToString(SHA256.HashData(Encoding.ASCII.GetBytes(Verifier)))
        };
        if (client == null) query["agent_name_hint"] = "THR'd Party Remote";
        else if (!string.IsNullOrEmpty(hint)) query["id_token_hint"] = hint;
        return Issuer + "/api/accounts/authorize?" + string.Join('&', query.Select(p => p.Key + "=" + Uri.EscapeDataString(p.Value)));
    }
    internal record Grant(string Client, string Code, string Redirect);
    internal Grant? Callback(string path, string redirect, string? client)
    {
        const string prefix = "/auth/callback?";
        if (!path.StartsWith(prefix, StringComparison.Ordinal)) return null;
        var args = new Dictionary<string, string>();
        foreach (var field in path[prefix.Length..].Split('&'))
        {
            string[] pair = field.Split('=', 2);
            if (pair.Length != 2 || !args.TryAdd(WebUtility.UrlDecode(pair[0]), WebUtility.UrlDecode(pair[1]))) return null;
        }
        if (args.GetValueOrDefault("state") != State) return null;
        string? issued = args.GetValueOrDefault("client_id") ?? client;
        if (args.ContainsKey("error") || args.GetValueOrDefault("iss", Issuer) != Issuer ||
            !args.TryGetValue("code", out var code) || code.Length == 0 || string.IsNullOrEmpty(issued) ||
            issued == Registration || client != null && client != issued) throw Auth();
        return new(issued, code, redirect);
    }

    public async Task<Grant> Login(string host, string? client, string? hint, CancellationToken cancel)
    {
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        string address = listener.LocalEndpoint.ToString()!;
        string redirect = $"http://{address}/auth/callback";
        Browse(Authorize(redirect, host, client, hint));
        while (true)
        {
            using var socket = await listener.AcceptTcpClientAsync(cancel);
            using var stream = socket.GetStream();
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancel);
            timeout.CancelAfter(5000);
            try
            {
                byte[] buffer = new byte[16384];
                int length = 0;
                while (length < buffer.Length)
                {
                    int n = await stream.ReadAsync(buffer.AsMemory(length), timeout.Token);
                    if (n == 0) break;
                    length += n;
                    if (buffer.AsSpan(0, length).IndexOf("\r\n\r\n"u8) >= 0) break;
                }
                string request = Encoding.ASCII.GetString(buffer, 0, length);
                if (!request.EndsWith("\r\n\r\n", StringComparison.Ordinal)) continue;
                var lines = request.Split("\r\n");
                if (lines[0].Split(' ') is not ["GET", var path, _] ||
                    !lines.Contains("Host: " + address, StringComparer.OrdinalIgnoreCase)) continue;
                var grant = Callback(path, redirect, client);
                if (grant == null) continue;
                const string reply = "HTTP/1.1 200 OK\r\nContent-Type: text/plain; charset=utf-8\r\nConnection: close\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\n\r\n";
                await stream.WriteAsync(Encoding.UTF8.GetBytes(reply + Text("THR'd Party Remote로 돌아가세요. 이 창은 닫아도 됩니다.",
                    "Return to THR'd Party Remote. You can close this window.")), timeout.Token);
                return grant;
            }
            catch (IOException) { }
            catch (OperationCanceledException) when (!cancel.IsCancellationRequested) { }
        }
    }

    public (string subject, string email) Verify(string token, string client, JsonArray keys)
    {
        static byte[] Decode(string value) => System.Buffers.Text.Base64Url.DecodeFromChars(value);
        if (token.Split('.') is not [var header, var body, var signature]) throw Auth();
        var alg = JsonNode.Parse(Decode(header))!;
        if ((string?)alg["alg"] != "RS256" || (string?)alg["kid"] is not string kid) throw Auth();
        var key = keys.FirstOrDefault(k => (string?)k?["kid"] == kid && (string?)k?["kty"] == "RSA") ?? throw Auth();
        using var rsa = RSA.Create();
        rsa.ImportParameters(new RSAParameters { Modulus = Decode((string)key["n"]!), Exponent = Decode((string)key["e"]!) });
        if (rsa.KeySize < 2048 || !rsa.VerifyData(Encoding.ASCII.GetBytes(header + "." + body), Decode(signature),
            HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1)) throw Auth();
        var claims = JsonNode.Parse(Decode(body))!;
        string?[] aud = claims["aud"] is JsonArray a ? a.Select(n => (string?)n).ToArray() : [(string?)claims["aud"]];
        if ((string?)claims["iss"] != Issuer || !aud.Contains(client) ||
            (aud.Length != 1 || claims["azp"] != null) && (string?)claims["azp"] != client ||
            (string?)claims["nonce"] != Nonce || (long?)claims["exp"] is not long exp ||
            exp <= DateTimeOffset.UtcNow.ToUnixTimeSeconds() || (string?)claims["sub"] is not string sub || sub.Length == 0) throw Auth();
        return (sub, (string?)claims["email"] ?? "ChatGPT");
    }
}
