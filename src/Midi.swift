import Foundation
import CoreMIDI

enum LinkError: String, Error {
    case disconnected = "THR30II USB MIDI를 찾을 수 없습니다."
    case timeout = "THR 응답이 없습니다. Yamaha THR Remote에서 USB 연결을 완료한 뒤 다시 읽어 주세요."
    case invalid = "현재 THR 톤의 형식이나 모델 정보를 확인할 수 없습니다."
    case changed = "앰프 설정이 달라졌습니다. THR에서 다시 읽어 주세요."
    case mismatch = "기기 반영 결과가 다릅니다. LIVE를 중단했습니다. 현재 톤을 다시 읽어 주세요."
}

final class Midi {
    private var client: MIDIClientRef = 0, input: MIDIPortRef = 0, output: MIDIPortRef = 0
    private var source: MIDIEndpointRef = 0, dest: MIDIEndpointRef = 0
    private let lock = NSCondition()
    private var buffer = [UInt8](), replies = [[UInt8]]()
    private var receiving = false
    private let header:[UInt8] = [0xf0,0,1,12,0x24,2,0x4d]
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
        guard MIDIClientCreateWithBlock("My THR Remote" as CFString, &client, nil) == 0,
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
                    if buffer.starts(with:header),buffer.count >= 15 {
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
        let bytes = words.flatMap { w in (0..<4).map {UInt8(truncatingIfNeeded:w >> (8*$0))} }
        let end=UInt8(bytes.count-1)
        var msg = header+[type,seq,0,end>>4,end&15]
        seq=(seq+1)&127
        for i in stride(from:0,to:bytes.count,by:7) {
            var bucket:UInt8=0, block=[UInt8](repeating:0,count:7)
            for j in 0..<min(bytes.count-i,7) {
                let b=bytes[i+j]
                bucket |= (b>>7) << (6-j)
                block[j]=b&127
            }
            msg += [bucket]+block
        }
        try send(msg+[0xf7])
    }
    private func start(){
        lock.lock()
        replies=[];buffer=[];receiving=true
        lock.unlock()
    }
    private func stop(){
        lock.lock();receiving=false;lock.unlock()
    }
    private func next(_ deadline:Date) throws -> (UInt8, UInt8, [UInt8]) {
        lock.lock()
        defer {lock.unlock()}
        while replies.isEmpty {
            if !lock.wait(until:deadline) {throw LinkError.timeout}
        }
        let b=replies.removeFirst()
        let n=Int(b[10])*16+Int(b[11])+1
        guard b.count == 13+8*((n+6)/7) else {throw LinkError.invalid}
        var data=[UInt8]()
        for i in 0..<n {
            let k=12+i/7*8, j=i%7
            data.append(b[k+1+j]|(((b[k]>>(6-j))&1)<<7))
        }
        return (b[7],b[9],data)
    }
    func read() throws -> [UInt8] {
        start()
        defer {stop()}
        try frame(1,[12,4,UInt32.max])
        var patch=[UInt8]()
        let until=Date().addingTimeInterval(1.5)
        var part:UInt8=0
        while Date()<until {
            let (type,num,bytes)=try next(until)
            if type != 1 {continue}
            guard num==part, part<10 else {throw LinkError.invalid}
            patch+=bytes
            part+=1
            if patch.count>=8 {
                let expected=8+Int(patch[4])+256*Int(patch[5])
                guard patch.count<=expected else {throw LinkError.invalid}
                if patch.count==expected {return patch}
            }
            if bytes.count<256 {throw LinkError.invalid}
        }
        throw LinkError.timeout
    }
    func adjust(_ fields:[UInt32])throws{
        let model=fields.count==2
        guard model || fields.count==4 else {throw LinkError.invalid}
        try frame(0,model ? [8,8]:[10,16])
        Thread.sleep(forTimeInterval:0.006)
        try frame(0,fields)
        Thread.sleep(forTimeInterval:model ? 0.055 : 0.025)
    }
}

final class Device {
    private var midi:Midi?
    private var previous:Tone?
    private func snapshot(_ midi:Midi)throws->Tone{
        do{return try Tone(midi.read())}
        catch LinkError.timeout{
            guard midi.online else {throw LinkError.disconnected}
            Thread.sleep(forTimeInterval:0.1)
            return try Tone(midi.read())
        }
    }
    func read()throws->Fields{
        previous=nil
        if midi?.online != true {midi=try Midi()}
        guard let midi else {throw LinkError.disconnected}
        let current=try snapshot(midi)
        previous=current
        return current.values
    }
    // Only the active tone. Check for front-panel edits before sending changes.
    func apply(_ target:Fields)throws->Fields{
        guard let old=previous,let midi,midi.online else {throw LinkError.disconnected}
        previous=nil
        let current=try snapshot(midi)
        guard old.values.allSatisfy({current.matches($0.key,$0.value)}) else {throw LinkError.changed}
        let keys=target.keys.sorted { a,b in
            func order(_ k:String)->Int {
                if !k.contains("."){return 0}
                if k.hasSuffix("Enable"){return 2}
                return 1
            }
            return (order(a),a)<(order(b),b)
        }
        let commands=try keys.compactMap{ key -> [UInt32]? in
            // A model switch may reset parameters even when their old values matched.
            let unit=String(key.prefix(while:{$0 != "."}))
            let newModel=key.contains(".") && target[unit].map{!current.matches(unit,$0)} == true
            if !newModel && current.matches(key,target[key]!) {return nil}
            return try current.command(key,target[key]!)
        }
        for cmd in commands {try midi.adjust(cmd)}
        let result=try snapshot(midi)
        guard target.allSatisfy({result.matches($0.key,$0.value)}) else {throw LinkError.mismatch}
        previous=result
        return result.values
    }
}
