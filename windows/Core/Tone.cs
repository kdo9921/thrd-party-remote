global using Fields = System.Collections.Generic.Dictionary<string, object>;
global using static ThrRemote.Check;
global using System.Text.Json;
global using System.Text;
using System.Buffers.Binary;

namespace ThrRemote;

internal static class Check
{
    public static bool Korean => System.Globalization.CultureInfo.CurrentUICulture.TwoLetterISOLanguageName == "ko";
    public static string Text(string ko, string en) => Korean ? ko : en;
    public static InvalidDataException Invalid() => new(Text("톤 또는 요청 형식이 올바르지 않습니다.", "Invalid tone or request."));
    public static IOException Offline() => new(Text("THR30II USB MIDI를 찾을 수 없습니다.", "THR30II USB MIDI device not found."));
    public static void Require(bool valid)
    {
        if (!valid) throw Invalid();
    }
    public static uint Word(byte[] data, int i) => BinaryPrimitives.ReadUInt32LittleEndian(data.AsSpan(i));
    public static byte[] Bytes(params uint[] words)
    {
        var bytes = new byte[words.Length * 4];
        for (int i = 0; i < words.Length; i++)
            BinaryPrimitives.WriteUInt32LittleEndian(bytes.AsSpan(i * 4), words[i]);
        return bytes;
    }
    public static Fields Target(JsonElement args) => args.GetProperty("target").EnumerateObject()
        .ToDictionary(p => p.Name, p => p.Value.ValueKind == JsonValueKind.String
            ? (object)p.Value.GetString()! : p.Value.GetDouble());
}

internal sealed class Tone
{
    internal const string Cabinet = "GuitarProc.SpkSimType";
    static readonly string[] Units = ["GuitarProc", "FX1", "Amp", "FX2", "FX3", "FX4"];
    static readonly Dictionary<string, string[]> Parameters = new()
    {
        ["Amp"] = ["Drive", "Bass", "Mid", "Treble", "Master"],
        ["FX1"] = ["Sustain", "Level"],
        ["FX2"] = ["Depth", "Speed", "Freq", "Pre", "Feedback"],
        ["FX3"] = ["Time", "Feedback", "Bass", "Treble"],
        ["FX4"] = ["Time", "Decay", "PreDelay", "Tone"],
        ["GuitarProc"] = ["FX1Enable", "FX2Enable", "FX3Enable", "FX4Enable", "FX2Mix",
            "FX3Mix", "FX4WetSend", "SpkSimType", "GateEnable", "Thresh", "Decay"]
    };
    static readonly Dictionary<string, string[]> Models = new()
    {
        ["FX2"] = ["Phaser", "BiasTremolo", "L6Flanger", "StereoSquareChorus"],
        ["FX3"] = ["TapeEcho", "L6DigitalDelay"],
        ["FX4"] = ["StandardSpring", "SmallRoom1", "LargePlate1", "ReallyLargeHall"]
    };

    // Firmware 1.50.0b truncates the symbol download. Same scoped IDs as src/Tone.swift.
    internal static readonly Dictionary<string, uint> Usb150b = new()
    {
        ["THR10C_Deluxe"] = 74, ["Master"] = 76, ["BassState"] = 79, ["MidState"] = 80, ["TrebleState"] = 81,
        ["DriveState"] = 82, ["MasterState"] = 83, ["Bass"] = 84, ["Mid"] = 86, ["Treble"] = 87, ["Drive"] = 88,
        ["Thresh"] = 105, ["Decay"] = 107, ["THR10C_Mini"] = 113, ["THR10X_Brown1"] = 120, ["THR10_Modern"] = 127,
        ["THR10X_South"] = 132, ["THR10C_DC30"] = 136, ["THR10X_Brown2"] = 139, ["THR10_Flat"] = 143,
        ["THR10_Aco_Condenser1"] = 147, ["THR10_Aco_Dynamic1"] = 151, ["THR10_Aco_Tube1"] = 152,
        ["THR10_Lead"] = 153, ["THR30_Stealth"] = 156, ["THR30_SR101"] = 163, ["THR30_Blondie"] = 168,
        ["THR10_Bass_Mesa"] = 171, ["THR30_FLead"] = 175, ["THR30_Carmen"] = 178, ["THR10_Flat_B"] = 180,
        ["THR10_Flat_V"] = 181, ["THR10C_BJunior2"] = 182, ["THR10_Bass_Eden_Marcus"] = 183,
        ["THR30_JKBass2"] = 184, ["THR10_Brit"] = 187, ["RedComp"] = 189, ["SustainState"] = 190,
        ["LevelState"] = 191, ["Sustain"] = 192, ["Level"] = 193, ["Phaser"] = 208, ["SpeedState"] = 209,
        ["FeedbackState"] = 210, ["Speed"] = 212, ["Feedback"] = 214, ["BiasTremolo"] = 220, ["DepthState"] = 221,
        ["Depth"] = 224, ["L6Flanger"] = 226, ["FreqState"] = 227, ["Freq"] = 228, ["StereoSquareChorus"] = 230,
        ["PreState"] = 231, ["Pre"] = 232, ["TapeEcho"] = 235, ["TimeState"] = 236, ["Time"] = 237,
        ["L6DigitalDelay"] = 241, ["StandardSpring"] = 243, ["ToneState"] = 244, ["Tone"] = 246,
        ["LargePlate1"] = 249, ["DecayState"] = 250, ["PreDelayState"] = 251, ["PreDelay"] = 252,
        ["ReallyLargeHall"] = 254, ["SmallRoom1"] = 256, ["GateEnable"] = 260, ["SpkSimType"] = 263,
        ["Y2GuitarFlow"] = 264, ["FX1"] = 265, ["Amp"] = 268, ["FX2"] = 270, ["FX2Mix"] = 272, ["FX3"] = 273,
        ["FX3Mix"] = 275, ["FX4"] = 276, ["FX1EnableState"] = 280, ["FX2MixState"] = 282,
        ["FX2EnableState"] = 283, ["FX3MixState"] = 285, ["FX3EnableState"] = 286, ["FX4EnableState"] = 289,
        ["GateEnableState"] = 291, ["SpkSimTypeState"] = 294, ["ThreshState"] = 295, ["FX4WetSendState"] = 296,
        ["FX4WetSend"] = 298, ["FX3Enable"] = 302, ["FX2Enable"] = 303, ["FX1Enable"] = 304, ["FX4Enable"] = 306,
        ["GuitarProc"] = 316, ["AudioVolume"] = 331, ["GuitarVolume"] = 341,
    };

    internal static Dictionary<string, uint> ParseSymbols(byte[] data)
    {
        Require(data.Length >= 8 && Word(data, 4) == data.Length);
        uint count = Word(data, 0);
        Require(count > 0 && count <= (data.Length - 9) / 12);
        int start = 8 + 12 * (int)count;
        var result = new Dictionary<string, uint>();
        for (int n = 0; n < count; n++)
        {
            uint offset = Word(data, 8 + 12 * n), size = Word(data, 16 + 12 * n);
            Require((long)start + offset + size < data.Length && data[start + offset + size] == 0);
            result.TryAdd(Encoding.UTF8.GetString(data, start + (int)offset, (int)size), (uint)n);
        }
        return result;
    }

    readonly Dictionary<string, uint> symbols;
    readonly Dictionary<string, byte[]> records = new();
    readonly byte[] metadata;
    public Fields Values { get; } = new();

    public Tone(byte[] raw, Dictionary<string, uint> symbols)
    {
        this.symbols = symbols;
        var names = symbols.ToDictionary(p => p.Value, p => p.Key);
        int Short(int i) => BinaryPrimitives.ReadUInt16LittleEndian(raw.AsSpan(i));
        string Id(int i) => names.GetValueOrDefault((uint)Short(i), "");
        Require(raw.Length is > 128 and <= 4096 && Word(raw, 0) == 1 && Word(raw, 4) == raw.Length - 8
            && raw.AsSpan(40, 4).SequenceEqual("PSRP"u8) && Word(raw, 50) is >= 1 and <= 64);
        int length = Short(50), i = 110 + length;
        Require(i <= raw.Length && raw.AsSpan(i - 4, 4).SequenceEqual("TRTG"u8));
        Values["name"] = Encoding.UTF8.GetString(raw, 54, length).Split('\0')[0];
        metadata = raw[24..i];
        while (i + 6 <= raw.Length)
        {
            if (Short(i) is 2 or 4) { i += 6; continue; }
            Require(Short(i) == 3 && i + 30 <= raw.Length);
            var unit = Id(i + 6);
            int end = i + 30 + 10 * Short(i + 26);
            Require(end <= raw.Length);
            if (Parameters.TryGetValue(unit, out var allowed))
            {
                string model = Id(i + 16);
                Require(model.Length > 0 && Values.TryAdd(unit, model));
                var record = new List<byte>(raw[i..(i + 30)]);
                for (int j = i + 30; j < end; j += 10)
                {
                    var key = Id(j).Replace("State", "");
                    if (!allowed.Contains(key)) continue;
                    uint bits = Word(raw, j + 6);
                    bool legacy = key.EndsWith("Enable") && bits == BitConverter.SingleToUInt32Bits(1);
                    double number = Short(j + 4) == 3 || legacy ? BitConverter.UInt32BitsToSingle(bits) : bits;
                    Require(double.IsFinite(number) && Values.TryAdd(unit + "." + key, number));
                    record.AddRange(raw[j..(j + 6)]);
                    record.AddRange(Bytes(legacy ? 1u : bits));
                }
                record[26] = checked((byte)((record.Count - 30) / 10));
                record[27] = 0;
                records.Add(unit, record.ToArray());
            }
            i = end;
        }
        Require(i == raw.Length && Units.All(Values.ContainsKey) && (string)Values["GuitarProc"] == "Y2GuitarFlow"
            && (string)Values["FX1"] == "RedComp" && Parameters["Amp"].All(k => Values.ContainsKey("Amp." + k)));
    }

    public byte[] Payload(string name)
    {
        byte[] text = Encoding.UTF8.GetBytes(name);
        Require(text.Length is >= 1 and <= 63 && !text.Contains((byte)0));
        byte[] end = [4, 0, 0, 128, 0, 0];
        List<byte> payload = [..metadata[..26], ..Bytes((uint)text.Length + 1), ..text, 0,
            ..metadata[(30 + (int)Word(metadata, 26))..]];
        foreach (var unit in Units)
        {
            payload.AddRange(records[unit]);
            if (unit != "GuitarProc") payload.AddRange(end);
        }
        return [..payload, ..end, 2, 0, 0, 128, 0, 0];
    }

    public bool Matches(string key, object value) => Values.TryGetValue(key, out var stored) &&
        (value is double d ? stored is double n && Math.Abs(n - d) < 0.0001 : stored.Equals(value));

    public bool Verified(Fields target) =>
        Values.GetValueOrDefault(Cabinet) is double c && c is >= 0 and <= 16 && c == Math.Truncate(c) &&
        Values.GetValueOrDefault("GuitarProc.GateEnable") is 0d or 1d &&
        Values.GetValueOrDefault("GuitarProc.Thresh") is double t && t is >= -96 and <= 0 &&
        Values.GetValueOrDefault("GuitarProc.Decay") is double d && d is >= 0 and <= 1 &&
        target.All(p => Matches(p.Key, p.Value));

    uint[] Command(string key, object value)
    {
        uint Id(string s) => symbols.TryGetValue(s, out uint id) ? id : throw Invalid();
        var parts = key.Split('.');
        string unit = parts[0];
        if (parts.Length == 1 && value is string model)
        {
            Require(unit == "Amp" ? model.StartsWith("THR", StringComparison.Ordinal)
                : Models.TryGetValue(unit, out var choices) && choices.Contains(model));
            return [Id(unit), Id(model)];
        }
        Require(parts.Length == 2 && Parameters.TryGetValue(unit, out var valid) && valid.Contains(parts[1]));
        double n = value is double number ? number : throw Invalid();
        string parameter = parts[1];
        if (parameter.EndsWith("Enable"))
        {
            Require(n is 0 or 1);
            return [Id(unit), Id(parameter), 3, (uint)n];
        }
        if (key == Cabinet)
        {
            Require(n is >= 0 and <= 16 && Math.Truncate(n) == n);
            return [Id(unit), Id(parameter), 2, (uint)n];
        }
        Require(parameter == "Thresh" ? n is >= -96 and <= 0 : n is >= 0 and <= 1);
        return [Id(unit), Id(parameter), 4, BitConverter.SingleToUInt32Bits((float)n)];
    }

    public List<uint[]> Commands(Fields target)
    {
        static int Order(string key) => !key.Contains('.') ? 0 : key.EndsWith("Enable") ? 2 : 1;
        bool Changed(string unit) => target.TryGetValue(unit, out var model) && !Matches(unit, model);
        List<uint[]> commands = [];
        foreach (string key in target.Keys.OrderBy(Order).ThenBy(k => k, StringComparer.Ordinal))
        {
            // An amp switch may reset the cab and gate. Only restore explicit settings.
            bool reset = Changed("Amp") && key is Cabinet or "GuitarProc.GateEnable" or "GuitarProc.Thresh" or "GuitarProc.Decay";
            var cmd = Command(key, target[key]);
            if (reset || Changed(key.Split('.')[0]) || !Matches(key, target[key])) commands.Add(cmd);
        }
        return commands;
    }
}
