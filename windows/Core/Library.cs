namespace ThrRemote;

internal sealed class Library(string root)
{
    public string Root => root;
    string PathOf(string filename) => Path.Combine(root, filename);
    public static void Write(string path, byte[] data)
    {
        string temp = path + "." + Guid.NewGuid() + ".tmp";
        try
        {
            File.WriteAllBytes(temp, data);
            File.Move(temp, path, true);
        }
        finally { File.Delete(temp); }
    }
    string Read(string filename, string fallback = "[]")
    {
        string path = PathOf(filename);
        return File.Exists(path) ? File.ReadAllText(path) : fallback;
    }
    string Labels()
    {
        try
        {
            var file = new FileInfo(PathOf("custom-labels.json"));
            if (file.Exists && file.Length <= 65536 && file.LinkTarget == null) return File.ReadAllText(file.FullName);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        return "";
    }
    static List<string> Factory()
    {
        var presets = new List<string>();
        var dirs = new[] { Environment.SpecialFolder.ProgramFiles, Environment.SpecialFolder.ProgramFilesX86 }
            .Select(Environment.GetFolderPath).Where(p => p.Length != 0).Distinct();
        foreach (string dir in dirs)
        foreach (string path in new[] { Path.Combine(dir, "Yamaha", "THR Remote"), Path.Combine(dir, "THR Remote") })
        {
            if (!Directory.Exists(path)) continue;
            var options = new EnumerationOptions { RecurseSubdirectories = true, MaxRecursionDepth = 4,
                IgnoreInaccessible = true, AttributesToSkip = FileAttributes.ReparsePoint };
            foreach (var file in new DirectoryInfo(path).EnumerateFiles("*.thrl6p", options).OrderBy(f => f.Name).Take(256))
            {
                try { if (file.Length < 1_000_000) presets.Add(File.ReadAllText(file.FullName)); }
                catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
            }
            if (presets.Count != 0) break;
        }
        return presets;
    }
    string[] Favorites() => JsonSerializer.Deserialize<string[]>(Read("favorites.json")) ?? [];
    void Favorites(string[] keys) => Write(PathOf("favorites.json"), JsonSerializer.SerializeToUtf8Bytes(keys));
    public object Handle(string action, JsonElement args)
    {
        switch (action)
        {
            case "init": return new { factory = Factory(), local = Read("library.json"), favorites = Favorites(), customLabels = Labels() };
            case "favorites":
                Favorites(args.GetProperty("keys").Deserialize<string[]>() ?? throw Invalid());
                return true;
            case "save":
                string data = args.GetProperty("data").GetString()!;
                Require(JsonSerializer.Deserialize<JsonElement>(data).ValueKind == JsonValueKind.Array);
                Write(PathOf("library.json"), Encoding.UTF8.GetBytes(data));
                if (args.TryGetProperty("removeFavorite", out var key) && key.GetString() is string s && s.StartsWith("local:"))
                    Favorites(Favorites().Where(k => k != s).ToArray());
                return true;
            default: throw Invalid();
        }
    }
    public void Backup(uint slot, string data)
    {
        string folder = Directory.CreateDirectory(PathOf("Memory Backups")).FullName;
        Require(JsonSerializer.Deserialize<JsonElement>(data).GetProperty("schema").GetString() == "L6Preset");
        Write(Path.Combine(folder, $"THR-{slot + 1}-{DateTime.UtcNow:yyyyMMdd-HHmmss-fffffff}.thrl6p"), Encoding.UTF8.GetBytes(data));
    }
}
