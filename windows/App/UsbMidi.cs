using System.Collections.Concurrent;
using System.IO;
using Windows.Devices.Enumeration;
using Windows.Devices.Midi;
using Windows.Storage.Streams;
using static ThrRemote.Check;

namespace ThrRemote;

internal sealed class UsbMidi : IMidiPort
{
    const string Container = "System.Devices.ContainerId";
    readonly MidiInPort input;
    readonly IMidiOutPort output;
    readonly BlockingCollection<byte[]> queue = new(256);

    static IEnumerable<DeviceInformation> Ports(string selector) =>
        DeviceInformation.FindAllAsync(selector, [Container]).AsTask().GetAwaiter().GetResult()
            .Where(p => p.IsEnabled && p.Name.Replace(" ", "").Contains("THR30II", StringComparison.OrdinalIgnoreCase)
                && !p.Name.Contains("DAW", StringComparison.OrdinalIgnoreCase));

    // Both endpoints must belong to the same physical device. Don't guess between amps.
    static (string input, string output)? Find()
    {
        var inputs = Ports(MidiInPort.GetDeviceSelector()).ToArray();
        if (inputs.Length != 1) return null;
        var outputs = Ports(MidiOutPort.GetDeviceSelector()).ToArray();
        if (outputs.Length != 1) return null;
        var i = inputs[0];
        var o = outputs[0];
        if (i.Properties.TryGetValue(Container, out var a) && o.Properties.TryGetValue(Container, out var b)
            && !Equals(a,b)) return null;
        return (i.Id, o.Id);
    }

    public static bool Detected() => Find() != null;
    public UsbMidi()
    {
        var pair = Find() ?? throw Offline();
        input = MidiInPort.FromIdAsync(pair.input).AsTask().GetAwaiter().GetResult() ?? throw Offline();
        try
        {
            output = MidiOutPort.FromIdAsync(pair.output).AsTask().GetAwaiter().GetResult() ?? throw Offline();
            input.MessageReceived += OnMessage;
        }
        catch { input.Dispose(); throw; }
    }
    void OnMessage(MidiInPort sender, MidiMessageReceivedEventArgs args)
    {
        if (args.Message.Type != MidiMessageType.SystemExclusive) return;
        var data = args.Message.RawData;
        if (data.Length is < 2 or > 4096) return;
        using var reader = DataReader.FromBuffer(data);
        var bytes = new byte[data.Length];
        reader.ReadBytes(bytes);
        queue.TryAdd(bytes);
    }
    public void Clear() { while (queue.TryTake(out _)) { } }
    public byte[] Receive(int milliseconds) =>
        queue.TryTake(out var packet, milliseconds) ? packet : throw new TimeoutException();
    public void Send(byte[] packet)
    {
        using var writer = new DataWriter();
        writer.WriteBytes(packet);
        output.SendBuffer(writer.DetachBuffer());
    }
    public void Dispose()
    {
        input.MessageReceived -= OnMessage;
        input.Dispose();
        output.Dispose();
    }
}
