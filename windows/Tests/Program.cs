using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using ThrRemote;
using static ThrRemote.Check;

static void Refuses(Action action)
{
    try { action(); }
    catch (Exception e) when (e is InvalidDataException or IOException or ApplicationException) { return; }
    throw new Exception("Unexpected acceptance");
}

for (int n = 1; n <= 256; n++)
{
    byte[] data = Enumerable.Range(0, n).Select(i => (byte)(255 - i)).ToArray();
    var packet = Midi.Packet(1, 127, 0, data);
    Require(packet[0] == 240 && packet[^1] == 247 && packet[8] == 127);
    Require(packet.Skip(1).SkipLast(1).All(x => x < 128));
    Require(Midi.Unpack(packet).SequenceEqual(data));
    Refuses(() => Midi.Unpack(packet[..^1]));
}
var raw = FakePort.Dump();
var tone = new Tone(raw, Tone.Usb150b);
var target = tone.Values.Where(p => p.Key is not ("name" or "GuitarProc" or "FX1")).ToDictionary();
Require(tone.Commands(target).Count == 0);
Require(tone.Verified(target));
Require(tone.Commands(new() { [Tone.Cabinet] = 16d }).Single().SequenceEqual(new uint[] {316,263,2,16}));
Require(tone.Commands(new() { ["GuitarProc.GateEnable"] = 1d }).Single().SequenceEqual(new uint[] {316,260,3,1}));
var direct = tone.Commands(new() { ["Amp"] = "THR30_Blondie", ["Amp.Drive"] = .5 });
Require(direct.Count == 2 && direct[0].SequenceEqual(new uint[] {268,168}) && direct[1][1] == 88);
var preset = tone.Commands(new() { ["Amp"] = "THR30_Blondie", [Tone.Cabinet] = 0d, ["GuitarProc.GateEnable"] = 0d });
Require(preset.Count == 3 && preset[1][2] == 2 && preset[2][2] == 3);
foreach (double bad in new[] { -1, 1.1, 16.1, 17, double.NaN })
    Refuses(() => tone.Commands(new() { [Tone.Cabinet] = bad }));
Refuses(() => tone.Payload(new string('가',22)));
Refuses(() => new Tone(raw[..^2], Tone.Usb150b));
var payload = tone.Payload("연습");
var saved = new Tone([..Bytes(1, (uint)payload.Length + 16, 0, 0, 1, 0), ..payload], Tone.Usb150b);
Require(saved.Verified(target) && saved.Matches("name","연습"));
Console.WriteLine("PASS 7-bit frames, tone roundtrip, model restore, cabinet enum and gate types");

var fake = new FakePort();
using var device = new Device(() => true, () => fake);
bool backedUp = false;
object Call(string key, object? args = null, bool failBackup = false) =>
    device.Handle(key, JsonSerializer.SerializeToElement(args), (slot, _) =>
    {
        if (failBackup) throw new IOException();
        Require(slot == 3 && fake.Uploaded.Count == 0);
        backedUp = true;
    });
Require((string)Call("status") == "detected");
Call("read");
Require((string)Call("status") == "ready");
Call("adjust", new {target});
Require(fake.Writes == 0);
Refuses(() => Call("setOutput", new {channel="GuitarVolume",ticks=35,expected=.1}));
Require(fake.Writes == 0);
Require((float)Call("setOutput",new {channel="GuitarVolume",ticks=35,expected=.3}) == .35f);
Require(fake.Writes == 1);
var assignment = new {slot=3, confirmed=true, name="연습", target, backup="backup"};
Refuses(() => Call("assign", assignment));
Call("memories");
Refuses(() => Call("assign", assignment, true));
Require(fake.Uploaded.Count == 0);
Call("memories");
fake.Modified = true;
Refuses(() => Call("assign", assignment));
Require(fake.Uploaded.Count == 0);
fake.Modified = false;
Call("memories");
Call("assign", assignment);
Require(backedUp && fake.Uploaded.SequenceEqual(payload));
fake.LoseAck = true;
try
{
    Call("adjust", new {target=new Dictionary<string,double>{{Tone.Cabinet, 1}}});
    throw new Exception("Expected timeout");
}
catch (TimeoutException) { Require(fake.Writes == 2); }
Require((string)Call("status") == "detected");
Call("read");
Require(fake.Writes == 2);
Console.WriteLine("PASS no write replay after lost acknowledgement");
Console.WriteLine("PASS simulated handshake, read, status, outputs, stale preview and backup before upload");

var dir = Directory.CreateTempSubdirectory();
try
{
    string current = Path.Combine(dir.FullName, "THR'd Party Remote");
    string old = Path.Combine(dir.FullName, "My THR Remote");
    Require(Library.StorageDirectory(dir.FullName) == current);
    Directory.CreateDirectory(Path.Combine(old, "Memory Backups"));
    File.WriteAllText(Path.Combine(old, "Memory Backups", "example.thrl6p"), "test");
    File.WriteAllText(Path.Combine(old, "library.json"), "[]");
    Require(Library.StorageDirectory(dir.FullName) == current && !Directory.Exists(old));
    Require(File.ReadAllText(Path.Combine(current, "Memory Backups", "example.thrl6p")) == "test");
    Require(Library.StorageDirectory(dir.FullName) == current);
    Directory.CreateDirectory(old);
    File.WriteAllText(Path.Combine(old, "library.json"), "other");
    Require(Library.StorageDirectory(dir.FullName) == current);
    Require(File.ReadAllText(Path.Combine(current, "library.json")) == "[]");
    Require(File.ReadAllText(Path.Combine(old, "library.json")) == "other");
    Console.WriteLine("PASS fresh storage, migration, repeat launch and separate libraries");

    var testDir = dir.CreateSubdirectory("library");
    var lib = new Library(testDir.FullName);
    lib.Handle("favorites", JsonSerializer.SerializeToElement(new {keys = new[]{"local:first", "factory:test"}}));
    lib.Handle("save", JsonSerializer.SerializeToElement(new {data="[]",removeFavorite="local:first"}));
    var initial = JsonSerializer.SerializeToElement(lib.Handle("init",default));
    Require(initial.GetProperty("local").GetString() == "[]" && initial.GetProperty("favorites").GetArrayLength() == 1);
    var logos = testDir.CreateSubdirectory("logos");
    byte[] svg = "<svg xmlns='http://www.w3.org/2000/svg'/>"u8.ToArray();
    File.WriteAllBytes(Path.Combine(logos.FullName, "demo.svg"), svg);
    File.WriteAllBytes(Path.Combine(logos.FullName, "large.svg"), new byte[262145]);
    File.WriteAllBytes(Path.Combine(logos.FullName, "skip.txt"), svg);
    var images = JsonSerializer.SerializeToElement(lib.Handle("init",default)).GetProperty("customLogos");
    Require(images.EnumerateObject().Count() == 1 && images.GetProperty("demo").GetBytesFromBase64().SequenceEqual(svg));
    lib.Backup(3, """{"schema":"L6Preset"}""");
    Require(testDir.GetFiles("*.thrl6p", SearchOption.AllDirectories).Length == 1);
}
finally { dir.Delete(true); }

var attempt = new SignIn();
string callback = "/auth/callback?code=example&client_id=c&state=" + attempt.State;
Require(attempt.Callback(callback, "test", null)?.Client == "c");
Require(attempt.Callback(callback + "&state=fake", "test", null) == null);
Refuses(() => attempt.Callback(callback, "test", "different"));
var models = Designer.Choices(JsonNode.Parse("""{"models":[{"slug":"b","visibility":"list"},{"slug":"a","visibility":"hidden"},{"slug":"b","visibility":"list"}]}""")!);
Require(models.Length == 1 && models[0].slug == "b");
using var stream = new MemoryStream(Encoding.UTF8.GetBytes("""
data: {"type":"response.output_text.delta","delta":"demo"}
data: {"type":"response.completed"}
"""));
Require(await Designer.Read(stream, default) == "demo");
Console.WriteLine("PASS library, favorites, callback validation, model filtering and streaming");

sealed class FakePort : IMidiPort
{
    public static byte[] Dump()
    {
        var metadata = new byte[112];
        "PSRP"u8.CopyTo(metadata.AsSpan(40));
        metadata[50] = 2;
        metadata[54] = 65;
        "TRTG"u8.CopyTo(metadata.AsSpan(108));
        var bytes = new List<byte>(metadata);
        void Unit(uint unit, uint model, params (uint id, uint type, uint value)[] fields)
        {
            byte[] header = new byte[30];
            header[0] = 3;
            Bytes(unit).CopyTo(header,6);
            Bytes(model).CopyTo(header,16);
            header[26] = (byte)fields.Length;
            bytes.AddRange(header);
            foreach (var (id,type,value) in fields) bytes.AddRange([..Bytes(id), (byte)type, 0, ..Bytes(value)]);
        }
        uint half = BitConverter.SingleToUInt32Bits(.5f);
        Unit(316,264,(294,2,0),(291,1,0),(295,3,BitConverter.SingleToUInt32Bits(-38)),(250,3,half));
        Unit(265,189);
        Unit(268,153,(82,3,half),(79,3,half),(80,3,half),(81,3,half),(83,3,half));
        Unit(270,208);
        Unit(273,235);
        Unit(276,243);
        var dump = bytes.ToArray();
        Bytes(1,(uint)dump.Length-8).CopyTo(dump,0);
        return dump;
    }

    readonly Queue<byte[]> queue = new();
    uint level = BitConverter.SingleToUInt32Bits(.3f);
    public int Writes;
    public bool Modified, LoseAck;
    public List<byte> Uploaded = [];
    uint uploadSize;
    public void Clear() => queue.Clear();
    public void Dispose() { }
    public byte[] Receive(int timeout) => queue.TryDequeue(out var b) ? b : throw new TimeoutException();
    public void Send(byte[] packet)
    {
        if (packet[1] == 0x7e)
        {
            queue.Enqueue([240,126,0,6,2,0,1,12,36,0,2,0,0,0,0,0,247]);
            return;
        }
        byte[] data = Midi.Unpack(packet);
        byte group = packet[7];
        void Answer(params uint[] words) => queue.Enqueue(Midi.Packet(group, 0, 0, Bytes(words)));
        if (Uploaded.Count < uploadSize)
        {
            Require(packet[9] == Uploaded.Count / 210);
            Uploaded.AddRange(data);
            return;
        }
        switch (Word(data,0))
        {
            case 1: Answer(1,4,0x01500062); break;
            case 0xdd54cd72: Answer(1,4,0); break;
            case 4 or 9 or 10: break;
            case uint.MaxValue:
                Require(Word(data,4) == 341);
                if (data.Length == 8) Answer(1,12,0,4,level);
                else { Writes++; level = Word(data,12); Answer(1,4,0); }
                break;
            case 316 when LoseAck:
                Require(Word(data,4) == 263);
                Writes++;
                break;
            case 12:
                bool saved = Word(data,8) == 3;
                byte[] raw = saved && Uploaded.Count > 0
                    ? [..Bytes(1,(uint)Uploaded.Count+16,0,0,1,0),..Uploaded] : Dump();
                if (Modified && saved) raw[54] = 66;
                int index=0;
                foreach (byte[] part in raw.Chunk(256)) queue.Enqueue(Midi.Packet(1,0,(byte)index++,part));
                break;
            case 13:
                Require(Word(data,8) == 3);
                uploadSize = Word(data, 4) - 20;
                break;
            default: throw new Exception("Unexpected command");
        }
    }
}
