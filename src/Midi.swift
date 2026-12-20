import Foundation
import CoreMIDI

enum LinkError: Error {
    case output, disconnected, timeout, firmware, session, symbols, invalid, changed, stale, unconfirmed, rejected, mismatch

    var message: String {
        switch self {
        case .output:
            return localized("본체 출력 음량을 확인하지 못했습니다.",
                             "Could not read the output levels.")
        case .disconnected:
            return localized("THR30II USB MIDI를 찾을 수 없습니다.",
                             "THR30II USB MIDI device not found.")
        case .timeout:
            return localized("앰프가 응답하지 않습니다. USB 연결과 앰프 전원을 확인하고 다시 읽어 주세요.",
                             "No response from the amp. Check the USB cable and amp power, then read the tone again.")
        case .firmware:
            return localized("이 펌웨어의 USB MIDI 연결 방식을 지원하지 않습니다.",
                             "This firmware uses an unsupported USB MIDI protocol.")
        case .session:
            return localized("앰프가 USB MIDI 연결을 확인하지 않았습니다. 다른 편집기를 닫고 다시 읽어 주세요.",
                             "The amp did not confirm the USB MIDI connection. Close other editors and try again.")
        case .symbols:
            return localized("앰프에서 파라미터 목록을 읽지 못했습니다. USB를 다시 연결해 주세요.",
                             "Could not read the parameter list. Reconnect the USB cable.")
        case .invalid:
            return localized("현재 THR 톤의 형식이나 모델 정보를 확인할 수 없습니다.",
                             "Could not identify the current THR tone or amp model.")
        case .changed:
            return localized("앰프에서 설정이 바뀌었습니다.",
                             "The settings changed on the amp.")
        case .stale:
            return localized("본체 톤 또는 메모리가 바뀌었습니다. 다시 확인하고 할당하세요.",
                             "The tone or memory changed on the amp. Check the settings before assigning again.")
        case .unconfirmed:
            return localized("저장 결과를 확인하지 못했습니다. 본체 메모리를 다시 확인하세요.",
                             "Could not confirm the save. Check the amp’s user memory.")
        case .rejected:
            return localized("앰프가 설정 변경을 거부했습니다.",
                             "The amp rejected the change.")
        case .mismatch:
            return localized("기기 반영 결과가 달라 현재 톤을 다시 읽습니다.",
                             "The amp settings differ. Reading the current tone again.")
        }
    }
}

extension Array where Element == UInt8 {
    func littleWord(_ i:Int) -> UInt32 {
        UInt32(self[i]) | (UInt32(self[i+1])<<8) | (UInt32(self[i+2])<<16) | (UInt32(self[i+3])<<24)
    }
}

// THR-II global output levels, independent of all tone and memory parameters.
enum OutputChannel:String,CaseIterable {
    case guitar="GuitarVolume", audio="AudioVolume"

    func id(in symbols:[String]) throws -> UInt32 {
        guard let id=symbols.firstIndex(of:rawValue) else {throw LinkError.output}
        return UInt32(id)
    }
    static func decode(_ data:[UInt8]) throws -> Float? {
        guard data.count==20,data.littleWord(0)==1,data.littleWord(4)==12,
              data.littleWord(8)==0,data.littleWord(12)==4 else {return nil}
        let level=Float(bitPattern:data.littleWord(16))
        guard (0...1).contains(level) else {throw LinkError.output}
        return level
    }
    func command(in symbols:[String],ticks:Int)throws->[UInt32] {
        guard (0...100).contains(ticks) else {throw LinkError.invalid}
        return try [.max,id(in:symbols),4,(Float(ticks)/100).bitPattern]
    }
}

final class Midi {
    private var client: MIDIClientRef = 0, input: MIDIPortRef = 0, output: MIDIPortRef = 0
    private var source: MIDIEndpointRef = 0, dest: MIDIEndpointRef = 0
    private let lock = NSCondition()
    private var buffer = [UInt8](), replies = [[UInt8]]()
    private var receiving = false
    private static let header:[UInt8] = [0xf0,0,1,12,0x24,2,0x4d]
    static func label(_ port: MIDIEndpointRef) -> String {
        var name: Unmanaged<CFString>?
        MIDIObjectGetStringProperty(port, kMIDIPropertyDisplayName, &name)
        return name?.takeRetainedValue() as String? ?? ""
    }
    static func endpoints() -> (source:MIDIEndpointRef,dest:MIDIEndpointRef)? {
        func matches(_ p: MIDIEndpointRef) -> Bool {
            let name = Self.label(p).uppercased()
            guard name.contains("THR30II"), !name.contains("DAW") else {return false}
            var offline:Int32 = 0
            MIDIObjectGetIntegerProperty(p,kMIDIPropertyOffline,&offline)
            return offline == 0
        }
        guard let src = (0..<MIDIGetNumberOfSources()).map(MIDIGetSource).first(where: matches),
              let dst = (0..<MIDIGetNumberOfDestinations()).map(MIDIGetDestination).first(where: {
                  matches($0) && entityID($0) == entityID(src)
              }) else {return nil}
        return (src,dst)
    }
    private static func entityID(_ endpoint:MIDIEndpointRef) -> MIDIEntityRef {
        var entity:MIDIEntityRef = 0
        MIDIEndpointGetEntity(endpoint,&entity)
        return entity
    }
    var online:Bool {
        guard let pair = Self.endpoints() else {return false}
        return source == pair.source && dest == pair.dest
    }
    init() throws {
        let name = Bundle.main.object(forInfoDictionaryKey:"CFBundleName") as? String ?? ProcessInfo.processInfo.processName
        guard MIDIClientCreateWithBlock(name as CFString, &client, nil) == 0,
              let pair = Self.endpoints() else {throw LinkError.disconnected}
        source = pair.source
        dest = pair.dest
        guard MIDIOutputPortCreate(client,"Request" as CFString,&output) == 0,
              MIDIInputPortCreateWithBlock(client,"Response" as CFString,&input, { [weak self] packets,_ in
                  for packet in packets.unsafeSequence() {
                      self?.receive(Array(packet.bytes()))
                  }
              }) == 0, MIDIPortConnectSource(input,source,nil) == 0 else {throw LinkError.disconnected}
    }
    deinit { if client != 0 { MIDIClientDispose(client) } }
    private func receive(_ bytes: [UInt8]) {
        lock.lock()
        defer {lock.unlock()}
        guard receiving else {return}
        for b in bytes where b < 0xf8 {
            if b == 0xf0 { buffer = [b] }
            else if !buffer.isEmpty {
                buffer.append(b)
                if b == 0xf7 {
                    if (buffer.starts(with:Self.header) && buffer.count >= 15) ||
                       (buffer.count==17 && buffer.starts(with:[0xf0,0x7e]) && buffer[3]==6 && buffer[4]==2) {
                        replies.append(buffer)
                        lock.signal()
                    }
                    buffer = []
                } else if buffer.count > 4096 {buffer = []}
            }
        }
    }
    private func send(_ message:[UInt8]) throws {
        var packets = MIDIPacketList()
        let status = withUnsafeMutablePointer(to: &packets) { ptr -> OSStatus in
            let first = MIDIPacketListInit(ptr)
            _ = MIDIPacketListAdd(ptr,MemoryLayout<MIDIPacketList>.size,first,0,message.count,message)
            return MIDISend(output,dest,ptr)
        }
        if status != 0 {throw LinkError.disconnected}
    }
    private var seq:UInt8=0
    private func frame(_ type:UInt8,_ words:[UInt32]) throws {
        try send(Self.packet(type,seq,0,Self.bytes(words)))
        seq=(seq+1)&127
    }
    static func bytes(_ words:[UInt32])->[UInt8] {
        words.flatMap { w in (0..<4).map {UInt8(truncatingIfNeeded:w >> (8*$0))} }
    }
    private static func packet(_ type:UInt8,_ sequence:UInt8,_ index:UInt8,_ bytes:[UInt8])->[UInt8] {
        let end=UInt8(bytes.count-1)
        var msg = header+[type,sequence,index,end>>4,end&15]
        for i in stride(from:0,to:bytes.count,by:7) {
            var bucket:UInt8=0, block=[UInt8](repeating:0,count:7)
            for j in 0..<min(bytes.count-i,7) {
                let b=bytes[i+j]
                bucket |= (b>>7) << (6-j)
                block[j]=b&127
            }
            msg += [bucket]+block
        }
        return msg+[0xf7]
    }
    // B-command 0x0D has its own sequence number. All continuations share
    // the next one. 210 payload bytes fit in one 253-byte MIDI message.
    static func memoryPackets(slot:UInt32,payload:[UInt8],sequence:UInt8)throws->[[UInt8]] {
        guard slot<5,(128...4072).contains(payload.count) else {throw LinkError.invalid}
        let size=UInt32(payload.count)
        var frames=[packet(1,sequence,0,bytes([13,size+20,slot,size+12,0,1,0]))]
        for i in stride(from:0,to:payload.count,by:210) {
            let part=Array(payload[i..<min(i+210,payload.count)])
            frames.append(packet(1,(sequence+1)&127,UInt8(i/210),part))
        }
        return frames
    }
    func upload(_ slot:UInt32,payload:[UInt8])throws {
        let packets=try Self.memoryPackets(slot:slot,payload:payload,sequence:seq)
        seq=(seq+2)&127
        for packet in packets {
            guard online else {throw LinkError.disconnected}
            try send(packet)
            Thread.sleep(forTimeInterval:0.02)
        }
        Thread.sleep(forTimeInterval:0.2)
    }
    func recall(_ slot:UInt32)throws {
        guard slot<5,online else {throw LinkError.invalid}
        try frame(1,[14,4,slot])
        Thread.sleep(forTimeInterval:0.12)
    }
    private func start(){
        lock.lock()
        replies=[];buffer=[];receiving=true
        lock.unlock()
    }
    private func stop(){
        lock.lock();receiving=false;lock.unlock()
    }
    private func message(_ deadline:Date) throws -> [UInt8] {
        lock.lock()
        defer {lock.unlock()}
        while replies.isEmpty {
            if !lock.wait(until:deadline) {throw LinkError.timeout}
        }
        return replies.removeFirst()
    }
    private func next(_ deadline:Date) throws -> (UInt8, UInt8, [UInt8]) {
        var b=try message(deadline)
        while !b.starts(with:Self.header) {b=try message(deadline)}
        guard b[10]<16,b[11]<16 else {throw LinkError.invalid}
        let n=Int(b[10])*16+Int(b[11])+1
        guard b.count == 13+8*((n+6)/7) else {throw LinkError.invalid}
        var data=[UInt8]()
        for i in 0..<n {
            let k=12+i/7*8, j=i%7
            data.append(b[k+1+j]|(((b[k]>>(6-j))&1)<<7))
        }
        return (b[7],b[9],data)
    }
    private func response(_ group:UInt8) throws -> UInt32 {
        let deadline=Date().addingTimeInterval(1)
        while Date()<deadline {
            let (kind,index,data)=try next(deadline)
            if kind==group && index==0 && data.count==12 &&
               data.starts(with:[1,0,0,0,4,0,0,0]) {
                return data.littleWord(8)
            }
        }
        throw LinkError.timeout
    }

    // THR-II startup messages per SYSEX_PROTOCOL_THR30II, pp. 2 and 9–10.
    // MIDI session setup is separate from parameter or user-memory changes.
    func connect() throws -> UInt32 {
        start()
        defer {stop()}
        try send([0xf0,0x7e,0x7f,6,1,0xf7])
        let until=Date().addingTimeInterval(1)
        while true {
            let msg=try message(until)
            if msg.count==17 && msg[1]==0x7e && Array(msg[5..<12])==[0,1,12,0x24,0,2,0] {break}
            if Date()>=until {throw LinkError.timeout}
        }
        Thread.sleep(forTimeInterval:0.12)
        try frame(0,[1,0])
        let version=try response(0)
        let profile:UInt32
        switch version {
        case 0x01300063: profile=0x686fbeeb
        case 0x0131006b: profile=0x9809eb24
        case 0x01400061: profile=0x7986615c
        case 0x01420067,0x01430062,0x01440061,0x01500062: profile=0xdd54cd72
        default: throw LinkError.firmware
        }
        try frame(0,[4,4])
        Thread.sleep(forTimeInterval:0.008)
        try frame(0,[profile])
        guard try response(0)==0 else {throw LinkError.session}
        try frame(1,[1,0])
        guard try response(1)==version else {throw LinkError.session}
        return version
    }

    // Both downloads use a length-prefixed series of numbered frames.
    private func download(_ group:UInt8,_ request:[UInt32],limit:Int) throws -> [UInt8] {
        start()
        defer {stop()}
        try frame(group,request)
        var bytes=[UInt8]()
        let until=Date().addingTimeInterval(group==0 ? 3 : 1.5)
        var part:UInt8=0
        while Date()<until {
            let (type,num,data)=try next(until)
            if type != group {continue}
            if part==0 && data.count<256 {continue}
            guard num==part else {throw LinkError.invalid}
            bytes+=data
            part+=1
            let expected=8+Int(bytes.littleWord(4))
            guard bytes.littleWord(0)==1,bytes.count<=expected,expected<=limit else {throw LinkError.invalid}
            if bytes.count==expected {return bytes}
            guard data.count==256 else {throw LinkError.invalid}
        }
        throw LinkError.timeout
    }
    func symbolData() throws -> [UInt8] {
        Array(try download(0,[3,0],limit:24576).dropFirst(8))
    }
    func read(_ slot:UInt32 = .max) throws -> [UInt8] {
        try download(1,[12,4,slot],limit:4096)
    }
    func output(_ channel:OutputChannel,symbols:[String])throws->Float {
        guard online else {throw LinkError.disconnected}
        let id=try channel.id(in:symbols)
        start()
        defer {stop()}
        try frame(0,[9,8])
        Thread.sleep(forTimeInterval:0.008)
        try frame(0,[.max,id])
        let deadline=Date().addingTimeInterval(0.4)
        while Date()<deadline {
            let (kind,index,data)=try next(deadline)
            if kind==0,index==0,let value=try OutputChannel.decode(data) {return value}
        }
        throw LinkError.timeout
    }
    func adjust(_ fields:[UInt32])throws{
        guard online else {throw LinkError.disconnected}
        let model=fields.count==2
        guard model || fields.count==4 else {throw LinkError.invalid}
        // Serialize writes against the THR's own acknowledgement, including
        // the model switch that resets knobs before we restore them.
        start()
        defer {stop()}
        try frame(0,model ? [8,8]:[10,16])
        Thread.sleep(forTimeInterval:0.006)
        try frame(0,fields)
        guard try response(0)==0 else {throw LinkError.rejected}
        // Some firmware acknowledges a command before the DSP is ready.
        // Cabinet selection (enum) can also load a new DSP model.
        let loadsModel=model || fields[2]==2
        Thread.sleep(forTimeInterval:loadsModel ? 0.075 : 0.03)
    }
}

final class Device {
    private var midi:Midi?
    private var previous:Tone?
    private var symbols=[String]()
    private var preview=[[UInt8]]()
    private func reset(){
        preview=[]
        previous=nil
        midi=nil
        symbols=[]
    }
    func status()->String {
        if let midi, !midi.online {reset()}
        // A port can still exist while the amp is silent or has been
        // changed on its front panel. Prove readiness with a read, not a write.
        if let midi,let previous {
            do {
                let actual=try Tone(midi.read(),symbols:symbols)
                if previous.values.allSatisfy({actual.matches($0.key,$0.value)}) {return "ready"}
                self.previous=nil
            } catch {reset()}
        }
        return Midi.endpoints()==nil ? "offline" : "detected"
    }
    private func open()throws->Midi {
        if let midi,midi.online,!symbols.isEmpty {return midi}
        reset()
        let link=try Midi()
        let version=try link.connect()
        symbols = version==0x01500062 ? Tone.usb150b : try Tone.parseSymbols(link.symbolData())
        midi=link
        return link
    }
    private static func snapshot(_ read:()throws->Tone,onTimeout:()->Void={})throws->Tone{
        do{return try read()}
        catch LinkError.timeout{
            onTimeout()
            Thread.sleep(forTimeInterval:0.1)
            return try read()
        }
    }
    func read()throws->Fields{
        // A power cycle can reuse the same CoreMIDI endpoint. Reopen once on
        // a read timeout, never replay a partially transmitted edit.
        previous=nil
        for attempt in 0...1 {
            do {
                let link=try open()
                let current=try Tone(link.read(),symbols:symbols)
                previous=current
                return current.values
            } catch {
                reset()
                if attempt==0,let failure=error as? LinkError,
                   failure == .timeout || failure == .disconnected {
                    Thread.sleep(forTimeInterval:0.25)
                    continue
                }
                throw error
            }
        }
        throw LinkError.timeout
    }
    func memories()throws->[Fields] {
        preview=[]
        guard let midi,midi.online,previous != nil else {throw LinkError.disconnected}
        let slots=try (0..<5).map{try midi.read(UInt32($0))}
        let list=try slots.map{try Tone($0,symbols:symbols).values}
        preview=slots
        return list
    }

    func recall(_ slot:UInt32)throws->Fields {
        guard slot<5,let midi,midi.online,previous != nil else {throw LinkError.disconnected}
        let stored=try Tone(midi.read(slot),symbols:symbols)
        previous=nil
        preview=[]
        try midi.recall(slot)
        let current=try Self.confirmed(stored.values){try Tone(midi.read(),symbols:symbols)}
        previous=current
        return current.values
    }

    func assign(_ slot:UInt32,name:String,target:Fields,backup:()throws->Void)throws {
        defer {preview=[]}
        guard slot<5,preview.count==5,let midi,midi.online,let previous else {throw LinkError.stale}
        let before=try midi.read(slot)
        guard before==preview[Int(slot)] else {throw LinkError.stale}
        let current=try Tone(midi.read(),symbols:symbols)
        let editable=Set(current.values.keys).subtracting(["name","GuitarProc","FX1"])
        guard Set(target.keys)==editable,Self.verified(current,for:target),
              Self.verified(current,for:previous.values) else {throw LinkError.stale}
        let payload=try current.memoryPayload(name:name)
        var expected=current.values
        expected["name"]=name
        let dump=Midi.bytes([1,UInt32(payload.count+16),0,0,1,0])+payload
        guard Self.verified(try Tone(dump,symbols:symbols),for:expected) else {throw LinkError.invalid}
        try backup()
        // A missing reply does not imply a failed write. Retry reads only.
        do {
            try midi.upload(slot,payload:payload)
            _=try Self.confirmed(expected){try Tone(midi.read(slot),symbols:symbols)}
        } catch {throw LinkError.unconfirmed}
    }

    func outputs()throws->[String:Float] {
        guard let midi,previous != nil else {throw LinkError.disconnected}
        var levels=[String:Float]()
        for channel in OutputChannel.allCases {
            levels[channel.rawValue]=try midi.output(channel,symbols:symbols)
        }
        return levels
    }

    func setOutput(_ channel:OutputChannel,ticks:Int,expected:Float)throws->Float {
        guard let midi,previous != nil else {throw LinkError.disconnected}
        let command=try channel.command(in:symbols,ticks:ticks)
        // Never overwrite a more recent physical knob move with a stale screen value.
        let before=try midi.output(channel,symbols:symbols)
        guard abs(before-expected)<0.0001 else {throw LinkError.changed}
        if abs(before-Float(ticks)/100)<0.0001 {return before}
        try midi.adjust(command)
        for delay in [0.0,0.08,0.2] {
            if delay>0 {Thread.sleep(forTimeInterval:delay)}
            let actual=try midi.output(channel,symbols:symbols)
            if abs(actual-Float(ticks)/100)<=1/255 {return actual}
            if abs(actual-before)>0.0001 {break}
        }
        throw LinkError.output
    }

    // Only the active tone. Check for front-panel edits before sending changes.
    func apply(_ target:Fields)throws->Fields{
        guard let old=previous,let midi,midi.online else {throw LinkError.disconnected}
        previous=nil
        func sample()throws->Tone {
            guard midi.online else {throw LinkError.disconnected}
            return try Tone(midi.read(),symbols:old.symbols)
        }
        let current=try Self.snapshot(sample)
        guard old.values.allSatisfy({current.matches($0.key,$0.value)}) else {throw LinkError.changed}
        let result=try Self.write(from:current,to:target,send:midi.adjust,read:sample)
        previous=result
        return result.values
    }

    static func write(from current:Tone,to target:Fields,send:([UInt32])throws->Void,read:()throws->Tone)throws->Tone {
        let commands=try Self.commands(from:current,to:target)
        for cmd in commands {try send(cmd)}
        // The THR can acknowledge a standalone cabinet change but keep the
        // old cabinet. Only retry if every read shows the exact starting tone.
        let key="GuitarProc.SpkSimType"
        var retryCab=commands.count==1 && target[key].map{!current.matches(key,$0)}==true
        func check()throws->Tone {
            let result=try snapshot(read,onTimeout:{retryCab=false})
            if retryCab {
                retryCab=(current.values as NSDictionary).isEqual(to:result.values)
            }
            return result
        }
        do {return try confirmed(target,read:check)}
        catch LinkError.mismatch where retryCab {
            try send(commands[0])
            return try confirmed(target,read:check)
        }
    }

    // Poll only on a mismatch. Never relax explicit settings.
    static func confirmed(_ target:Fields,read:()throws->Tone)throws->Tone {
        for delay in [0.0,0.08,0.22] {
            if delay>0 {Thread.sleep(forTimeInterval:delay)}
            let result=try read()
            if verified(result,for:target) {return result}
        }
        throw LinkError.mismatch
    }

    static func verified(_ result:Tone,for target:Fields)->Bool {
        // Direct amp switches omit the cabinet and noise gate controls.
        // Require valid readback even when the device chooses these values.
        guard let cab=result.values["GuitarProc.SpkSimType"] as? NSNumber,
              (0...16).contains(cab.intValue),cab.doubleValue==Double(cab.intValue),
              let gate=result.values["GuitarProc.GateEnable"] as? NSNumber,
              gate.doubleValue==0 || gate.doubleValue==1,
              let threshold=result.values["GuitarProc.Thresh"] as? NSNumber,
              (-96...0).contains(threshold.doubleValue),
              let decay=result.values["GuitarProc.Decay"] as? NSNumber,
              (0...1).contains(decay.doubleValue)
              else {return false}
        return target.allSatisfy{result.matches($0.key,$0.value)}
    }

    static func commands(from current:Tone,to target:Fields)throws->[[UInt32]]{
        let keys=target.keys.sorted { a,b in
            func order(_ k:String)->Int {
                if !k.contains("."){return 0}
                if k.hasSuffix("Enable"){return 2}
                return 1
            }
            return (order(a),a)<(order(b),b)
        }
        let ampChanged=target["Amp"].map{!current.matches("Amp",$0)} == true
        return try keys.compactMap{ key -> [UInt32]? in
            // A model switch may reset parameters even when their old values matched.
            let unit=String(key.prefix(while:{$0 != "."}))
            let newModel=key.contains(".") && target[unit].map{!current.matches(unit,$0)} == true
            // A preset can request the prior values even though the amp
            // change will reset them, so send explicit values after the amp.
            let ampDefault=ampChanged && ["GuitarProc.SpkSimType","GuitarProc.GateEnable","GuitarProc.Thresh","GuitarProc.Decay"].contains(key)
            if !newModel && !ampDefault && current.matches(key,target[key]!) {return nil}
            return try current.command(key,target[key]!)
        }
    }
}
