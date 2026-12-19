import Foundation

// Synthetic state only. The command planner does not open a MIDI port.
extension Tone {
    init(testValues:Fields) {
        symbols=Self.usb150b
        values=testValues
    }
}

@main struct AmpSwitch {
    static func checkMemoryFrames()throws {
        func unpack(_ frame:[UInt8])->[UInt8] {
            precondition(frame.count<=253 && frame.last==247)
            precondition(frame.starts(with:[240,0,1,12,36,2,77,1]))
            precondition(frame.dropFirst().dropLast().allSatisfy{$0<128})
            let length=Int(frame[10])*16+Int(frame[11])+1
            var result=[UInt8]()
            for j in 0..<length {
                let k=12+8*(j/7)
                let high=(frame[k] >> (6-j%7)) & 1
                result.append(frame[k+1+j%7] | high<<7)
            }
            return result
        }
        for n in [210,211,594,604,630,635,670] {
            let payload=(0..<n).map{UInt8(truncatingIfNeeded:$0)}
            for slot:UInt32 in 0...4 {
                let frames=try Midi.memoryPackets(slot:slot,payload:payload,sequence:127)
                let header=unpack(frames[0])
                let count=UInt32(n)
                let words:[UInt32]=[13,count+20,slot,count+12,0,1,0]
                precondition(words.indices.allSatisfy{header.littleWord($0*4)==words[$0]})
                precondition(frames.count==1+(n+209)/210 && frames[0][8]==127)
                for (i,f) in frames.dropFirst().enumerated(){
                    precondition(f[8]==0 && Int(f[9])==i)
                }
                precondition(frames.dropFirst().flatMap(unpack)==payload)
            }
        }
        for slot:UInt32 in [5,UInt32.max] {
            do {
                _=try Midi.memoryPackets(slot:slot,payload:[UInt8](repeating:0,count:600),sequence:0)
                preconditionFailure("Invalid memory slot accepted")
            } catch LinkError.invalid {}
        }
        print("PASS USER MEMORY 1–5, framing, sequence wrap, 7-bit encoding, invalid slots")
    }

    static func main() throws {
        try checkMemoryFrames()
        for (channel,id) in [(OutputChannel.guitar,UInt32(341)),(.audio,331)] {
            for n in [0,35,40,100] {
                let f=Float(n)/100
                let cmd=try channel.command(in:Tone.usb150b,ticks:n)
                precondition(cmd==[UInt32.max,id,4,f.bitPattern])
                let decoded=try OutputChannel.decode(Midi.bytes([1,12,0,4,f.bitPattern]))
                precondition(decoded==f)
            }
            for n in [-1,101] {
                do{_=try channel.command(in:Tone.usb150b,ticks:n);fatalError("Invalid output")}catch LinkError.invalid{}
            }
            do{_=try channel.id(in:[]);fatalError("Missing symbol")}catch LinkError.output{}
        }
        for n in [Float.nan,Float.infinity,-0.1,1.01] {
            do{_=try OutputChannel.decode(Midi.bytes([1,12,0,4,n.bitPattern]));fatalError("Invalid output reply")}catch LinkError.output{}
        }
        let ack=try OutputChannel.decode(Midi.bytes([1,4,0]))
        precondition(ack==nil)
        print("PASS independent THR output IDs, global commands, limits and replies")
        let cabinet="GuitarProc.SpkSimType"
        let threshold="GuitarProc.Thresh",decay="GuitarProc.Decay"
        let amp="THR10_Lead",gate="GuitarProc.GateEnable"
        let switches=Tone(testValues:[:])
        for key in ["GateEnable","FX1Enable","FX2Enable","FX3Enable","FX4Enable"] {
            for on in 0...1 {
                let cmd=try switches.command("GuitarProc."+key,on)
                precondition(Array(cmd.suffix(2))==[3,UInt32(on)])
            }
        }
        for value in [-1.0,1.25,16.0000001,17.0,Double.infinity,Double.nan] {
            do {
                _=try switches.command(cabinet,value)
                preconditionFailure("Invalid cabinet index accepted")
            } catch LinkError.invalid {}
        }
        for cab in 0...16 {
            let base:Fields=["Amp":amp, cabinet:cab, "Amp.Drive":0.5,threshold:-38.0,decay:0.6,gate:0]
            let before=Tone(testValues:base)
            let noChange=try Device.commands(from:before,to:base)
            precondition(noChange.isEmpty)
            var target=base
            // Check the wire format independently of Tone.command, including bypass.
            let next=(cab+1)%17
            target[cabinet]=next
            let cabOnly=try Device.commands(from:before,to:target)
            precondition(cabOnly==[[316,263,2,UInt32(next)]])
            precondition(!Device.verified(before,for:target))
            precondition(Device.verified(Tone(testValues:target),for:target))
            target=base
            target["Amp.Drive"]=0.25
            let gain=try Device.commands(from:before,to:target)
            let gainOnly=try before.command("Amp.Drive",0.25)
            precondition(gain==[gainOnly])

            for model in ["THR10C_Deluxe","THR30_Blondie","THR10_Brit"] {
                // Direct model edits let the amp select a cabinet. In the
                // observed Lead to Deluxe switch the cabinet went from 0 to 13.
                target=base
                target["Amp"]=model
                for key in [cabinet,threshold,decay,gate]{target.removeValue(forKey:key)}
                let direct=try Device.commands(from:before,to:target)
                let modelChange=try before.command("Amp",model)
                let drive=try before.command("Amp.Drive",0.5)
                precondition(direct==[modelChange,drive])
                var reply=target
                reply[cabinet]=model=="THR10C_Deluxe" ? 13 : (cab+1)%17
                reply[gate] = model=="THR10_Brit" ? 1 : 0
                reply[threshold] = model=="THR10_Brit" ? -16.0 : -33.0
                reply[decay] = 0.205
                precondition(Device.verified(Tone(testValues:reply),for:target))
                for (key,badValue) in [(threshold,-98.0),(decay,1.1),(gate,0.5)] {
                    var bad=reply
                    bad[key]=badValue
                    precondition(!Device.verified(Tone(testValues:bad),for:target))
                    bad.removeValue(forKey:key)
                    precondition(!Device.verified(Tone(testValues:bad),for:target))
                }
                for invalid in [-1.0,17.0,2.5] {
                    var bad=reply
                    bad[cabinet]=invalid
                    precondition(!Device.verified(Tone(testValues:bad),for:target))
                }
                precondition(!Device.verified(Tone(testValues:target),for:target))
                precondition(!Device.verified(before,for:target))
                var wrongDrive=reply
                wrongDrive["Amp.Drive"]=0.9
                precondition(!Device.verified(Tone(testValues:wrongDrive),for:target))
                // The following knob edit must not send the old cabinet back.
                var edited=reply
                edited["Amp.Drive"]=0.25
                let followUp=try Device.commands(from:Tone(testValues:reply),to:edited)
                precondition(followUp==[gainOnly])

                for desired in [cab,(cab+1)%17] {
                    target=base
                    target["Amp"]=model
                    target[cabinet]=desired
                    let commands=try Device.commands(from:before,to:target)
                    let cabChange=try before.command(cabinet,desired)
                    // Stored tones, A/B and undo restore explicit selections.
                    precondition(!Device.verified(Tone(testValues:reply),for:target))
                    var restored=reply
                    restored[threshold]=base[threshold]
                    restored[decay]=base[decay]
                    restored[gate]=base[gate]
                    precondition(Device.verified(Tone(testValues:restored),for:target) == (desired==reply[cabinet] as? Int))
                    precondition(commands.first==modelChange)
                    for key in [threshold,decay,gate] {
                        let reset=try before.command(key,base[key]!)
                        precondition(commands.dropFirst().contains(reset))
                    }
                    precondition(commands.filter{$0==cabChange}.count==1)
                }
            }
        }
        // Classic/Boutique Lead turn the gate off. Modern Lead turns it on.
        let request:Fields=["Amp":"THR10_Brit"]
        let modern=Tone(testValues:["Amp":"THR10_Brit",cabinet:0,gate:1,threshold:-16,decay:0.205])
        let stale=Tone(testValues:["Amp":"THR30_Blondie",cabinet:3,gate:0,threshold:-33,decay:0.205])
        precondition(!Device.verified(modern,for:["Amp":"THR10_Brit",gate:0]))
        // Only a single, acknowledged cabinet write with three unchanged
        // snapshots may be repeated. Never overwrite a front-panel edit.
        var moved=modern.values
        moved[cabinet]=1
        let selected=Tone(testValues:moved)
        func exercise(_ replies:[Result<Tone,LinkError>],target:Fields,expectedWrites:Int,failure:LinkError?=nil)throws {
            var reads=0,writes=0
            do {
                let result=try Device.write(from:modern,to:target,send:{ _ in writes+=1 }) {
                    defer {reads+=1}
                    return try replies[reads].get()
                }
                precondition(failure==nil && result.matches(cabinet,1))
            } catch let error as LinkError {precondition(error==failure)}
            precondition(reads==replies.count && writes==expectedWrites)
        }
        let same=Result<Tone,LinkError>.success(modern)
        try exercise([same,same,.success(selected)],target:moved,expectedWrites:1)
        try exercise([same,same,same,.success(selected)],target:moved,expectedWrites:2)
        try exercise(Array(repeating:same,count:6),target:moved,expectedWrites:2,failure:.mismatch)
        try exercise([same,.success(stale),same],target:moved,expectedWrites:1,failure:.mismatch)
        try exercise([same,.failure(.timeout),same,same],target:moved,expectedWrites:1,failure:.mismatch)
        try exercise([.failure(.disconnected)],target:moved,expectedWrites:1,failure:.disconnected)
        try exercise([same,same,same],target:[gate:0],expectedWrites:1,failure:.mismatch)
        try exercise([same,same,same],target:[gate:0,cabinet:1],expectedWrites:2,failure:.mismatch)
        for expected in 1...3 {
            var count=0
            let result=try Device.confirmed(request) {
                count+=1
                return count==expected ? modern : stale
            }
            precondition(count==expected && result.matches(gate,1))
        }
        var count=0
        do{
            _=try Device.confirmed(request) {count+=1;return stale}
            preconditionFailure("persistent mismatch must stop LIVE")
        }catch LinkError.mismatch{precondition(count==3)}
        do{
            _=try Device.confirmed(request) {count+=1;throw LinkError.disconnected}
            preconditionFailure("disconnect must stop LIVE")
        }catch LinkError.disconnected{precondition(count==4)}
        print("PASS cabinet selection, amp defaults, explicit snapshots, gate switch, delayed replies, persistent mismatch, disconnect")
    }
}
