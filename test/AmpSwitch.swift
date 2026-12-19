import Foundation

// Synthetic state only. The command planner does not open a MIDI port.
extension Tone {
    init(testValues:Fields) {
        symbols=Self.usb150b
        values=testValues
    }
}

@main struct AmpSwitch {
    static func main() throws {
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
        for cab in 0...16 {
            let base:Fields=["Amp":amp, cabinet:cab, "Amp.Drive":0.5,threshold:-38.0,decay:0.6,gate:0]
            let before=Tone(testValues:base)
            let noChange=try Device.commands(from:before,to:base)
            precondition(noChange.isEmpty)
            var target=base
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
        print("PASS amp defaults, explicit snapshots, gate switch, delayed replies, persistent mismatch, disconnect")
    }
}
