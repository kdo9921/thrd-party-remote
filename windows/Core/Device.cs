namespace ThrRemote;

// Called on a serialized worker. A timeout invalidates the session, never replay writes.
internal sealed class Device(Func<bool> detect, Func<IMidiPort> open) : IDisposable
{
    Midi? port;
    Dictionary<string, uint> symbols = [];
    Tone? previous;
    byte[][] preview = [];
    Midi Link => port ?? throw Offline();

    public void Dispose()
    {
        previous = null;
        preview = [];
        port?.Dispose();
        port = null;
    }

    public object Handle(string action, JsonElement args, Action<uint, string> backup)
    {
        if (action == "status")
        {
            try
            {
                if (previous != null)
                {
                    if (Sample().Verified(previous.Values)) return "ready";
                    previous = null;
                }
            }
            catch { Dispose(); }
            return detect() ? "detected" : "offline";
        }
        if (action == "read") return Read();
        var last = previous ?? throw Offline();
        uint Slot()
        {
            uint slot = args.GetProperty("slot").GetUInt32();
            Require(slot < 5);
            return slot;
        }
        switch (action)
        {
            case "outputs":
                return new { GuitarVolume = Link.Output(symbols["GuitarVolume"]), AudioVolume = Link.Output(symbols["AudioVolume"]) };
            case "setOutput":
                return SetOutput(args.GetProperty("channel").GetString(), args.GetProperty("ticks").GetInt32(),
                    args.GetProperty("expected").GetSingle());
            case "memories":
                preview = [];
                var raw = Enumerable.Range(0, 5).Select(i => Link.Read((uint)i)).ToArray();
                var list = raw.Select(b => new Tone(b, symbols).Values).ToArray();
                preview = raw;
                return list;
            case "recall":
                uint slot = Slot();
                var stored = Sample(slot);
                previous = null;
                preview = [];
                Link.Recall(slot);
                previous = Confirm(stored.Values, () => Sample());
                return previous.Values;
            case "assign":
                try
                {
                    Require(args.GetProperty("confirmed").GetBoolean());
                    Assign(Slot(), args.GetProperty("name").GetString()!, Target(args), last,
                        args.GetProperty("backup").GetString()!, backup);
                    return true;
                }
                finally { preview = []; }
            case "adjust":
                previous = null;
                var current = Snapshot(() => Sample());
                if (!current.Verified(last.Values)) throw Changed();
                previous = Apply(current, Target(args));
                return previous.Values;
            default: throw Invalid();
        }
    }

    Tone Sample(uint slot = uint.MaxValue) => new(Link.Read(slot), symbols);
    static IOException Changed() => new(Text("본체 설정이 변경되었습니다. 다시 확인하세요.", "Settings changed on the amp. Check again."));
    static Tone Snapshot(Func<Tone> sample)
    {
        try { return sample(); }
        catch (TimeoutException) { Thread.Sleep(100); return sample(); }
    }
    Fields Read()
    {
        previous = null;
        for (int attempt = 0; ; attempt++)
        {
            try
            {
                if (port == null)
                {
                    port = new Midi(open());
                    symbols = Link.Connect();
                }
                previous = Sample();
                return previous.Values;
            }
            catch (Exception e)
            {
                Dispose();
                if (attempt > 0 || e is not (TimeoutException or IOException)) throw;
                Thread.Sleep(250);
            }
        }
    }

    float SetOutput(string? channel, int ticks, float expected)
    {
        Require(channel is "GuitarVolume" or "AudioVolume" && ticks is >= 0 and <= 100 && expected is >= 0 and <= 1);
        uint id = symbols[channel!];
        float before = Link.Output(id), target = ticks / 100f;
        if (Math.Abs(before - expected) >= 0.0001) throw Changed();
        if (Math.Abs(before - target) < 0.0001) return before;
        Link.Adjust([uint.MaxValue, id, 4, BitConverter.SingleToUInt32Bits(target)]);
        foreach (int delay in new[] { 0, 80, 200 })
        {
            Thread.Sleep(delay);
            float actual = Link.Output(id);
            if (Math.Abs(actual - target) <= 1f / 255) return actual;
            if (Math.Abs(actual - before) > 0.0001) break;
        }
        throw Changed();
    }

    static Tone Confirm(Fields target, Func<Tone> read)
    {
        foreach (int delay in new[] { 0, 80, 220 })
        {
            Thread.Sleep(delay);
            var result = read();
            if (result.Verified(target)) return result;
        }
        throw Changed();
    }

    Tone Apply(Tone current, Fields target)
    {
        var commands = current.Commands(target);
        foreach (var cmd in commands) Link.Adjust(cmd);
        // The one safe retry is an acknowledged, ignored cabinet-only edit,
        // after three identical reads and no timeout or front-panel change.
        bool retry = commands.Count == 1 && target.TryGetValue(Tone.Cabinet, out var cab) && !current.Matches(Tone.Cabinet, cab);
        Tone CheckResult()
        {
            var result = Snapshot(() =>
            {
                try { return Sample(); }
                catch { retry = false; throw; }
            });
            retry &= result.Values.Count == current.Values.Count &&
                current.Values.All(p => p.Value.Equals(result.Values.GetValueOrDefault(p.Key)));
            return result;
        }
        try { return Confirm(target, CheckResult); }
        catch (IOException) when (retry)
        {
            Link.Adjust(commands[0]);
            return Confirm(target, CheckResult);
        }
    }

    void Assign(uint slot, string name, Fields target, Tone last, string backup, Action<uint, string> save)
    {
        if (preview.Length != 5 || !Link.Read(slot).SequenceEqual(preview[slot])) throw Changed();
        var current = Sample();
        var editable = current.Values.Keys.Except(["name", "GuitarProc", "FX1"]).ToHashSet();
        if (!editable.SetEquals(target.Keys) || !current.Verified(last.Values) || !current.Verified(target)) throw Changed();
        var payload = current.Payload(name);
        var expected = new Fields(current.Values) { ["name"] = name };
        byte[] dump = [..Bytes(1, (uint)payload.Length + 16, 0, 0, 1, 0), ..payload];
        Require(new Tone(dump, symbols).Verified(expected));
        save(slot, backup);
        try
        {
            Link.Upload(slot, payload);
            Confirm(expected, () => Sample(slot));
        }
        catch
        {
            Dispose();
            throw new IOException(Text("저장 결과를 확인하지 못했습니다. 본체 메모리를 확인하세요.",
                "Save unconfirmed. Check the amp’s memory."));
        }
    }
}
