using System.Text.Json.Nodes;
namespace ThrRemote;

internal static class Designer
{
    internal record Model(string slug, string name);
    internal static Model[] Choices(JsonNode catalog)
    {
        var models = new List<Model>();
        foreach (var entry in catalog["models"]?.AsArray() ?? [])
        {
            if ((string?)entry?["visibility"] != "list" || (string?)entry["slug"] is not string slug
                || string.IsNullOrWhiteSpace(slug) || models.Any(m => m.slug == slug)) continue;
            var name = ((string?)entry["display_name"])?.Trim();
            models.Add(new(slug, string.IsNullOrEmpty(name) ? slug : name));
        }
        return models.ToArray();
    }

    internal static object Body(string model, string catalog, string input)
    {
        const string instructions = """
        Design guitar tones for a Yamaha THR-II. Return one JSON object without Markdown.
        The user supplies responseLanguage, guitar, pickup, base, previousRequest and request.
        Use request as the current goal and previousRequest as context for refinements.
        Approximate the requested song, player or mood without claiming to have heard any audio.

        Return {"name":"short tone title","reason":"brief explanation and playing tip","changes":{}}.
        Write reason in responseLanguage. Keep name within 63 UTF-8 bytes.
        Include only changed blocks in changes. Follow the block names and value types in base.
        Omit unchanged knobs. When switching effect models, specify all knobs for the new model.
        Use a boolean for enabled. Set knobs from 0 to 10 in tenths, except Thresh in dB from -96 to 0.
        For a new sound, pair an amp with a suitable cabinet and effects. Keep Master and compressor Level moderate.
        For refinements, preserve any settings the user asks to keep.
        Do not include tools, commands, memory slots or extra fields.

        The amp and cabinet keys below are exact THR names. Their values are tonal references only.
        Use an amp key for changes.amp.model and a cabinet key as the string changes.cabinet.
        For example, {"amp":{"model":"Classic Lead"},"cabinet":"British 4×12"} is a valid changes object.
        Each effect maps its model names to the available knob names.

        THR-II catalog
        """;
        return new { model, store = false, stream = true, input = new[] {
            new { role = "developer", content = instructions + "\n" + catalog }, new { role = "user", content = input }
        }};
    }

    internal static async Task<string> Read(Stream stream, CancellationToken cancel)
    {
        using var reader = new StreamReader(stream);
        StringBuilder text = new();
        while (await reader.ReadLineAsync(cancel) is string line)
        {
            if (!line.StartsWith("data:", StringComparison.Ordinal)) continue;
            var item = JsonNode.Parse(line[5..])!;
            switch ((string?)item["type"])
            {
                case "response.output_text.delta":
                    text.Append((string?)item["delta"]);
                    Require(text.Length <= 16384);
                    break;
                case "response.completed":
                    Require(text.Length > 0 && Encoding.UTF8.GetByteCount(text.ToString()) <= 16384);
                    return text.ToString();
                case "error" or "response.incomplete" or "response.failed" or "response.refusal.delta":
                    throw Invalid();
            }
        }
        throw Invalid();
    }
}
