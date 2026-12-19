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
        let amp="THR10_Lead"
        for cab in 0...16 {
            let base:Fields=["Amp":amp, cabinet:cab, "Amp.Drive":0.5]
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
                target.removeValue(forKey:cabinet)
                let direct=try Device.commands(from:before,to:target)
                let modelChange=try before.command("Amp",model)
                let drive=try before.command("Amp.Drive",0.5)
                precondition(direct==[modelChange,drive])
                var reply=target
                reply[cabinet]=model=="THR10C_Deluxe" ? 13 : (cab+1)%17
                precondition(Device.verified(Tone(testValues:reply),for:target))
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
                    precondition(Device.verified(Tone(testValues:reply),for:target) == (desired==reply[cabinet] as? Int))
                    precondition(commands.first==modelChange)
                    precondition(commands.last==cabChange)
                    precondition(commands.filter{$0==cabChange}.count==1)
                }
            }
        }
        print("PASS automatic cabinets, explicit snapshots, mismatch checks and follow-up edits")
    }
}
