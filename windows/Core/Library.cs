namespace ThrRemote;

internal sealed class Library(string root)
{
    public const string AppName = "THR'd Party Remote";
    public static string StorageDirectory(string parent)
    {
        string current = Path.Combine(parent, AppName);
        string legacy = Path.Combine(parent, "My THR Remote");
        if (!Directory.Exists(current) && Directory.Exists(legacy))
        {
            try { Directory.Move(legacy, current); }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
                // A previous WebView2 process may still have files open. Retry next launch.
                if (!Directory.Exists(current)) return legacy;
            }
        }
        return current;
    }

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
    // System.Text.Json sends byte arrays as base64, matching the Mac host.
    Dictionary<string, byte[]> Logos()
    {
        var images = new Dictionary<string, byte[]>();
        long remaining = 2 * 1024 * 1024;
        try
        {
            var folder = new DirectoryInfo(PathOf("logos"));
            if (!folder.Exists || folder.Attributes.HasFlag(FileAttributes.ReparsePoint)) return images;
            foreach (var file in folder.EnumerateFiles("*.svg").OrderBy(f => f.Name, StringComparer.Ordinal))
            {
                if (images.Count >= 64) break;
                try
                {
                    if (file.Attributes.HasFlag(FileAttributes.ReparsePoint) || file.Length is <= 0 or > 262144
                        || file.Length > remaining) continue;
                    byte[] data = File.ReadAllBytes(file.FullName);
                    if (data.Length != file.Length) continue;
                    images[Path.GetFileNameWithoutExtension(file.Name)] = data;
                    remaining -= data.Length;
                }
                catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
            }
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        return images;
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
            case "init": return new { factory = Factory(), local = Read("library.json"), favorites = Favorites(), customLabels = Labels(), customLogos = Logos() };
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
