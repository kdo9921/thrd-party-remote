using System.IO;
using System.Net.Http;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using static ThrRemote.Check;
using static ThrRemote.SignIn;

namespace ThrRemote;

internal sealed class Chat(string folder)
{
    sealed class Account
    {
        public string Client { get; set; } = "";
        public string Subject { get; set; } = "";
        public string Email { get; set; } = "";
        public string IdToken { get; set; } = "";
        public string Access { get; set; } = "";
        public string Refresh { get; set; } = "";
        public string Scope { get; set; } = "";
        public DateTimeOffset Expiry { get; set; }
        public bool Enabled => Access.Length != 0 && Scope.Split(' ').Contains(Permission);

        public void Renew(JsonNode data)
        {
            if ((string?)data["access_token"] is not string token || token.Length == 0 ||
                (double?)data["expires_in"] is not double seconds || seconds <= 0) throw Auth();
            Access = token;
            Expiry = DateTimeOffset.UtcNow.AddSeconds(seconds);
            if ((string?)data["refresh_token"] is { Length: > 0 } refresh) Refresh = refresh;
            Scope = (string?)data["scope"] ?? Scope;
        }
    }
    sealed class Store
    {
        public string Host { get; set; } = "urn:uuid:" + Guid.NewGuid();
        public List<Account> Accounts { get; set; } = [];
        public int Current { get; set; } = -1;
        public bool Welcomed { get; set; }
        public object Display(string warning = "")
        {
            var profile = Current == -1 ? null : Accounts[Current];
            bool enabled = profile?.Enabled == true;
            return new { accounts = Accounts.Select((a, i) => $"{a.Email} · {i + 1}").ToArray(),
                current = Current, enabled, connected = profile?.Access.Length > 0, welcome = enabled && !Welcomed, warning };
        }
    }

    readonly string file = Path.Combine(folder, "accounts.dpapi");
    static readonly HttpClient Http = new(new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false })
        { Timeout = TimeSpan.FromSeconds(90) };
    CancellationTokenSource? pending;

    Store Load() => !File.Exists(file) ? new Store() : JsonSerializer.Deserialize<Store>(
        ProtectedData.Unprotect(File.ReadAllBytes(file), null, DataProtectionScope.CurrentUser)) ?? throw Auth();
    void Save(Store store) => Library.Write(file, ProtectedData.Protect(
        JsonSerializer.SerializeToUtf8Bytes(store), null, DataProtectionScope.CurrentUser));

    public void Cancel() => pending?.Cancel();
    public async Task<object> Handle(string action, JsonElement args)
    {
        if (action == "aiUsage") { Browse("https://chatgpt.com/settings/usage"); return true; }
        if (action == "aiCancel") { Cancel(); return true; }
        if (pending != null) throw new InvalidOperationException(Text("이전 요청을 기다려 주세요.", "Wait for the previous request."));
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(action == "aiLogin" ? 180 : 100));
        pending = timeout;
        try { return await Perform(action, args, timeout.Token); }
        catch (OperationCanceledException) { throw new TimeoutException(); }
        catch (Exception e) when (e is not ApplicationException)
        {
            // Never pass tokens, response bodies or authorization URLs to the renderer.
            throw new ApplicationException(Text("ChatGPT 요청에 실패했습니다. 연결과 로그인을 확인하세요.",
                "Could not complete the ChatGPT request. Check your connection and sign-in."));
        }
        finally { pending = null; }
    }

    static void Status(HttpResponseMessage response)
    {
        switch ((int)response.StatusCode)
        {
            case 200: return;
            case 400 or 401: throw Auth();
            case 403: throw new ApplicationException(Text("ChatGPT 플랜 사용 권한을 확인하세요.", "Check your ChatGPT plan permissions."));
            case 429: throw new ApplicationException(Text("사용 한도에 도달했습니다.", "Usage or request limit reached."));
            default: throw Invalid();
        }
    }

    static async Task<JsonNode> Request(string url, CancellationToken ct, Dictionary<string, string>? form = null, string? token = null)
    {
        using var request = new HttpRequestMessage(form == null ? HttpMethod.Get : HttpMethod.Post, url);
        if (form != null) request.Content = new FormUrlEncodedContent(form);
        if (token != null) request.Headers.Authorization = new("Bearer", token);
        using var response = await Http.SendAsync(request, ct);
        Status(response);
        var body = await response.Content.ReadAsByteArrayAsync(ct);
        return body.Length == 0 ? new JsonObject() : JsonNode.Parse(body)!;
    }

    const string TokenEndpoint = Issuer + "/api/accounts/oauth/token";
    static async Task<Account> Login(string host, Account? saved, CancellationToken ct)
    {
        var attempt = new SignIn();
        var grant = await attempt.Login(host, saved?.Client, saved?.IdToken, ct);
        var data = await Request(TokenEndpoint, ct, new()
        {
            ["grant_type"] = "authorization_code", ["client_id"] = grant.Client, ["resource"] = Resource,
            ["code"] = grant.Code, ["redirect_uri"] = grant.Redirect, ["code_verifier"] = attempt.Verifier
        });
        string token = (string?)data["id_token"] ?? throw Auth();
        var keys = await Request(Issuer + "/.well-known/jwks.json", ct);
        var (subject, email) = attempt.Verify(token, grant.Client, keys["keys"]!.AsArray());
        if (saved != null && saved.Subject != subject) throw Auth();
        var account = new Account { Client = grant.Client, Subject = subject, Email = email, IdToken = token };
        account.Renew(data);
        return account;
    }

    async Task<object> Perform(string action, JsonElement args, CancellationToken ct)
    {
        var store = Load();
        var accounts = store.Accounts;
        int index = args.TryGetProperty("index", out var i) ? i.GetInt32() : -1;
        switch (action)
        {
            case "aiStatus": return store.Display();
            case "aiWelcome": store.Welcomed = true; break;
            case "aiSelect":
                Require(index >= 0 && index < accounts.Count);
                store.Current = index;
                break;
            case "aiLogin":
                Save(store);
                var profile = await Login(store.Host, index == -1 ? null : accounts[index], ct);
                int pos = accounts.FindIndex(a => a.Client == profile.Client);
                if (pos < 0) { store.Current = accounts.Count; accounts.Add(profile); }
                else
                {
                    if (accounts[pos].Subject != profile.Subject) throw Auth();
                    accounts[pos] = profile;
                    store.Current = pos;
                }
                break;
            case "aiLogout":
                var account = accounts[store.Current];
                string refresh = account.Refresh;
                account.IdToken = account.Refresh = account.Access = account.Scope = "";
                Save(store);
                try
                {
                    await Request(Issuer + "/api/accounts/oauth/revoke", ct, new()
                    {
                        ["client_id"] = account.Client, ["token"] = refresh, ["token_type_hint"] = "refresh_token"
                    });
                    return store.Display();
                }
                catch { return store.Display(Text("이 PC에서 로그아웃했습니다. ChatGPT 설정에서 연결을 확인하세요.",
                    "Signed out on this PC. Check access in ChatGPT settings.")); }
            case "aiModels" or "aiGenerate":
                if (index < 0 || index != store.Current || !accounts[index].Enabled) throw Auth();
                var user = accounts[index];
                if (user.Expiry < DateTimeOffset.UtcNow.AddMinutes(2))
                {
                    if (user.Refresh.Length == 0) throw Auth();
                    user.Renew(await Request(TokenEndpoint, ct, new()
                    {
                        ["grant_type"] = "refresh_token", ["client_id"] = user.Client,
                        ["refresh_token"] = user.Refresh, ["resource"] = Resource
                    }));
                    Save(store);
                    if (!user.Enabled) throw Auth();
                }
                var models = Designer.Choices(await Request(Resource + "/models", ct, token: user.Access));
                if (action == "aiModels") return models;
                string selected = args.GetProperty("model").GetString()!;
                var model = selected == "" ? models.FirstOrDefault() : models.FirstOrDefault(m => m.slug == selected);
                if (model == null) return new { models };
                string input = args.GetProperty("input").GetString()!, catalog = args.GetProperty("catalog").GetString()!;
                Require(catalog.Length > 0 && Encoding.UTF8.GetByteCount(input + catalog) <= 24000);
                using (var request = new HttpRequestMessage(HttpMethod.Post, Resource + "/responses"))
                {
                    request.Headers.Authorization = new("Bearer", user.Access);
                    request.Headers.Accept.ParseAdd("text/event-stream");
                    request.Content = JsonContent.Create(Designer.Body(model.slug, catalog, input));
                    using var response = await Http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, ct);
                    Status(response);
                    using var stream = await response.Content.ReadAsStreamAsync(ct);
                    return new { models, result = await Designer.Read(stream, ct) };
                }
            default: throw Invalid();
        }
        Save(store);
        return store.Display();
    }
}
