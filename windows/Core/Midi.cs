namespace ThrRemote;

internal interface IMidiPort : IDisposable
{
    void Send(byte[] packet);
    byte[] Receive(int milliseconds);
    void Clear();
}

internal sealed class Midi(IMidiPort port) : IDisposable
{
    static readonly byte[] Header = [0xf0, 0, 1, 12, 0x24, 2, 0x4d];
    byte sequence;
    public void Dispose() => port.Dispose();
    internal static byte[] Packet(byte group, byte seq, byte index, ReadOnlySpan<byte> data)
    {
        Require(data.Length is > 0 and <= 256);
        int end = data.Length - 1;
        var packet = new byte[13 + 8 * ((data.Length + 6) / 7)];
        Header.CopyTo(packet, 0);
        packet[7] = group;
        packet[8] = seq;
        packet[9] = index;
        packet[10] = (byte)(end >> 4);
        packet[11] = (byte)(end & 15);
        for (int i = 0; i < data.Length; i++)
        {
            int k = 12 + (i / 7) * 8;
            packet[k] |= (byte)((data[i] >> 7) << (6 - i % 7));
            packet[k + 1 + i % 7] = (byte)(data[i] & 127);
        }
        packet[^1] = 0xf7;
        return packet;
    }
    internal static byte[] Unpack(byte[] packet)
    {
        Require(packet.Length >= 13 && packet.AsSpan().StartsWith(Header) && packet[^1] == 0xf7
            && packet[10] <= 15 && packet[11] <= 15 && !packet.AsSpan(1, packet.Length - 2).ContainsAnyInRange((byte)128, byte.MaxValue));
        int length = 1 + packet[10] * 16 + packet[11];
        Require(packet.Length == 13 + 8 * ((length + 6) / 7));
        byte[] result = new byte[length];
        for (int i = 0; i < length; i++)
        {
            int k = 12 + (i / 7) * 8;
            result[i] = (byte)(packet[k + 1 + i % 7] | (((packet[k] >> (6 - i % 7)) & 1) << 7));
        }
        return result;
    }
    void Frame(byte group, params uint[] words)
    {
        port.Send(Packet(group, sequence, 0, Bytes(words)));
        sequence = (byte)((sequence + 1) & 127);
    }
    byte[] Receive(long until)
    {
        long left = until - Environment.TickCount64;
        if (left <= 0) throw new TimeoutException();
        return port.Receive((int)left);
    }
    IEnumerable<(byte index, byte[] data)> Responses(byte group, int timeout)
    {
        long until = Environment.TickCount64 + timeout;
        while (true)
        {
            var b = Receive(until);
            if (b.Length > 9 && b.AsSpan().StartsWith(Header) && b[7] == group)
                yield return (b[9], Unpack(b));
        }
    }
    uint Reply(byte group)
    {
        foreach (var (index, data) in Responses(group, 1000))
            if (index == 0 && data.Length == 12 && Word(data, 0) == 1 && Word(data, 4) == 4)
                return Word(data, 8);
        throw new TimeoutException();
    }

    public Dictionary<string, uint> Connect()
    {
        port.Clear();
        port.Send([0xf0, 0x7e, 0x7f, 6, 1, 0xf7]);
        long until = Environment.TickCount64 + 1000;
        while (Receive(until) is not [0xf0, 0x7e, _, 6, 2, 0, 1, 12, 0x24, 0, 2, 0, _, _, _, _, 0xf7]) { }
        Thread.Sleep(120);
        Frame(0, 1, 0);
        uint version = Reply(0);
        uint profile = version switch
        {
            0x01300063 => 0x686fbeeb,
            0x0131006b => 0x9809eb24,
            0x01400061 => 0x7986615c,
            0x01420067 or 0x01430062 or 0x01440061 or 0x01500062 => 0xdd54cd72,
            _ => throw new IOException(Text("지원하지 않는 펌웨어입니다.", "Unsupported firmware."))
        };
        Frame(0, 4, 4);
        Thread.Sleep(8);
        Frame(0, profile);
        Require(Reply(0) == 0);
        Frame(1, 1, 0);
        Require(Reply(1) == version);
        return version == 0x01500062 ? Tone.Usb150b : Tone.ParseSymbols(Download(0, 24576, 3, 0)[8..]);
    }

    byte[] Download(byte group, int limit, params uint[] request)
    {
        port.Clear();
        Frame(group, request);
        var bytes = new List<byte>();
        int part = 0, expected = 0;
        foreach (var (index, data) in Responses(group, group == 0 ? 3000 : 1500))
        {
            if (part == 0 && data.Length < 256) continue;
            Require(index == part++);
            if (index == 0)
            {
                Require(Word(data, 0) == 1 && Word(data, 4) <= limit - 8);
                expected = (int)Word(data, 4) + 8;
            }
            bytes.AddRange(data);
            if (bytes.Count == expected) return bytes.ToArray();
            Require(bytes.Count < expected && data.Length == 256);
        }
        throw new TimeoutException();
    }
    public byte[] Read(uint slot = uint.MaxValue) => Download(1, 4096, 12, 4, slot);
    public float Output(uint id)
    {
        port.Clear();
        Frame(0, 9, 8);
        Thread.Sleep(8);
        Frame(0, uint.MaxValue, id);
        foreach (var (index, data) in Responses(0, 400))
        {
            if (index != 0 || data.Length != 20 || Word(data, 0) != 1 || Word(data, 4) != 12
                || Word(data, 8) != 0 || Word(data, 12) != 4) continue;
            float level = BitConverter.UInt32BitsToSingle(Word(data, 16));
            Require(level is >= 0 and <= 1);
            return level;
        }
        throw new TimeoutException();
    }
    public void Adjust(uint[] command)
    {
        Require(command.Length is 2 or 4);
        bool model = command.Length == 2;
        port.Clear();
        Frame(0, model ? [8, 8] : [10, 16]);
        Thread.Sleep(6);
        Frame(0, command);
        if (Reply(0) != 0) throw new IOException(Text("앰프가 변경을 거부했습니다.", "The amp rejected the change."));
        Thread.Sleep(model || command[2] == 2 ? 75 : 30);
    }
    public void Recall(uint slot)
    {
        Require(slot < 5);
        Frame(1, 14, 4, slot);
        Thread.Sleep(120);
    }
    public void Upload(uint slot, byte[] payload)
    {
        Require(slot < 5 && payload.Length is >= 128 and <= 4072);
        uint size = (uint)payload.Length;
        Frame(1, 13, size + 20, slot, size + 12, 0, 1, 0);
        Thread.Sleep(20);
        for (int i = 0; i < payload.Length; i += 210)
        {
            port.Send(Packet(1, sequence, (byte)(i / 210), payload.AsSpan(i, Math.Min(210, payload.Length - i))));
            Thread.Sleep(20);
        }
        sequence = (byte)((sequence + 1) & 127);
        Thread.Sleep(200);
    }
}
