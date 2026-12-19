import Foundation
typealias Fields = [String:Any]
struct Tone {
    let symbols:[String]
    let values:Fields
    private var memoryUnits=[String:[UInt8]]()
    private var metadata=[UInt8]()
    static let units = ["Amp","FX1","FX2","FX3","FX4","GuitarProc"]
    static let parameters:[String:[String]]=[
        "Amp":["Drive","Bass","Mid","Treble","Master"],
        "FX1":["Sustain","Level"],"FX2":["Depth","Speed","Freq","Pre","Feedback"],
        "FX3":["Time","Feedback","Bass","Treble"],"FX4":["Time","Decay","PreDelay","Tone"],
        "GuitarProc":["FX1Enable","FX2Enable","FX3Enable","FX4Enable","FX2Mix","FX3Mix","FX4WetSend","SpkSimType","GateEnable","Thresh","Decay"]
    ]
    static let models:[String:[String]]=[
        "FX2":["Phaser","BiasTremolo","L6Flanger","StereoSquareChorus"],
        "FX3":["TapeEcho","L6DigitalDelay"],"FX4":["StandardSpring","SmallRoom1","LargePlate1","ReallyLargeHall"]
    ]
    // 1.50.0b sends only the last fragment of the symbol list over USB.
    // Protocol IDs for the controls we support, scoped to this exact firmware.
    static let usb150b:[String] = {
        var table=[String](repeating:"",count:373)
        let names:[Int:String]=[
            74:"THR10C_Deluxe",76:"Master",79:"BassState",80:"MidState",81:"TrebleState",
            82:"DriveState",83:"MasterState",84:"Bass",86:"Mid",87:"Treble",88:"Drive",
            105:"Thresh",107:"Decay",113:"THR10C_Mini",120:"THR10X_Brown1",127:"THR10_Modern",
            132:"THR10X_South",136:"THR10C_DC30",139:"THR10X_Brown2",143:"THR10_Flat",
            147:"THR10_Aco_Condenser1",151:"THR10_Aco_Dynamic1",152:"THR10_Aco_Tube1",
            153:"THR10_Lead",156:"THR30_Stealth",163:"THR30_SR101",168:"THR30_Blondie",
            171:"THR10_Bass_Mesa",175:"THR30_FLead",178:"THR30_Carmen",180:"THR10_Flat_B",
            181:"THR10_Flat_V",182:"THR10C_BJunior2",183:"THR10_Bass_Eden_Marcus",
            184:"THR30_JKBass2",187:"THR10_Brit",189:"RedComp",190:"SustainState",
            191:"LevelState",192:"Sustain",193:"Level",208:"Phaser",209:"SpeedState",
            210:"FeedbackState",212:"Speed",214:"Feedback",220:"BiasTremolo",221:"DepthState",
            224:"Depth",226:"L6Flanger",227:"FreqState",228:"Freq",230:"StereoSquareChorus",
            231:"PreState",232:"Pre",235:"TapeEcho",236:"TimeState",237:"Time",
            241:"L6DigitalDelay",243:"StandardSpring",244:"ToneState",246:"Tone",
            249:"LargePlate1",250:"DecayState",251:"PreDelayState",252:"PreDelay",
            254:"ReallyLargeHall",256:"SmallRoom1",260:"GateEnable",263:"SpkSimType",
            264:"Y2GuitarFlow",265:"FX1",268:"Amp",270:"FX2",272:"FX2Mix",273:"FX3",
            275:"FX3Mix",276:"FX4",280:"FX1EnableState",282:"FX2MixState",
            283:"FX2EnableState",285:"FX3MixState",286:"FX3EnableState",289:"FX4EnableState",
            291:"GateEnableState",294:"SpkSimTypeState",295:"ThreshState",296:"FX4WetSendState",
            298:"FX4WetSend",302:"FX3Enable",303:"FX2Enable",304:"FX1Enable",306:"FX4Enable",
            316:"GuitarProc",331:"AudioVolume",341:"GuitarVolume"
        ]
        for (index,name) in names {table[index]=name}
        return table
    }()

    static func parseSymbols(_ data:[UInt8])throws->[String] {
        guard data.count>=8,Int(data.littleWord(4))==data.count else {throw LinkError.symbols}
        let count=Int(data.littleWord(0)),base=8+12*count
        guard count>0,base<data.count else {throw LinkError.symbols}
        return try (0..<count).map { n in
            let begin=base+Int(data.littleWord(8+12*n)),end=begin+Int(data.littleWord(16+12*n))
            guard end<data.count,data[end]==0,let name=String(bytes:data[begin..<end],encoding:.utf8) else {throw LinkError.symbols}
            return name
        }
    }
    init(_ raw:[UInt8],symbols table:[String]) throws {
        let count=table.count
        symbols=table
        func word(_ i:Int)->Int {Int(raw[i])+256*Int(raw[i+1])}
        func id(_ i:Int)throws->String {
            let k=word(i)
            guard k<count else {throw LinkError.invalid}
            return table[k]
        }
        guard raw.count>128,word(0)==1,word(4)==raw.count-8,Array(raw[40..<44])==Array("PSRP".utf8),(1...64).contains(Int(raw.littleWord(50))),110+word(50)<=raw.count else {throw LinkError.invalid}
        var result:Fields=["name":String(decoding:raw[54..<(54+word(50))].prefix(while:{$0 != 0}),as:UTF8.self)]
        var i=110+word(50)
        guard Array(raw[(i-4)..<i])==Array("TRTG".utf8) else {throw LinkError.invalid}
        metadata=Array(raw[24..<i])
        while i+6<=raw.count {
            if [2,4].contains(word(i)){i+=6;continue}
            guard word(i)==3,i+30<=raw.count else {throw LinkError.invalid}
            let unit=try id(i+6),asset=try id(i+16),n=word(i+26)
            i+=30
            guard i+10*n<=raw.count else {throw LinkError.invalid}
            if Self.units.contains(unit) {
                guard result[unit]==nil else {throw LinkError.invalid}
                result[unit]=asset
                var record=Array(raw[i-30..<i])
                for offset in stride(from:i,to:i+10*n,by:10){
                    let key=try id(offset).replacingOccurrences(of:"State",with:"")
                    guard Self.parameters[unit]?.contains(key)==true else {continue}
                    let v=UInt32(word(offset+6)) | (UInt32(word(offset+8))<<16)
                    // Older builds sent enabled switches as Float(1). The THR can
                    // echo its raw bits inside a Boolean slot until the next edit.
                    let legacyOn=key.hasSuffix("Enable") && v==Float(1).bitPattern
                    let number=word(offset+4)==3 || legacyOn ? Float(bitPattern:v) : Float(v)
                    guard number.isFinite else {throw LinkError.invalid}
                    result[unit+"."+key]=Double(number)
                    record+=raw[offset..<offset+10]
                    if legacyOn {record.replaceSubrange((record.count-4)...,with:[1,0,0,0])}
                }
                guard let n=UInt8(exactly:(record.count-30)/10) else {throw LinkError.invalid}
                record[26]=n
                record[27]=0
                memoryUnits[unit]=record
            }
            i+=10*n
        }
        guard i==raw.count, result["GuitarProc"] as? String=="Y2GuitarFlow",
              result["FX1"] as? String=="RedComp",Self.units.allSatisfy({result[$0] != nil}),
              Self.parameters["Amp"]!.allSatisfy({result["Amp."+$0] != nil}) else {throw LinkError.invalid}
        values=result
    }
    // A live dump includes system and routing units absent from the shorter
    // USER MEMORY format. Keep the guitar tree and its typed parameter records.
    func memoryPayload(name:String)throws->[UInt8] {
        let utf8=Array(name.utf8)
        guard (1...63).contains(utf8.count),!utf8.contains(0),metadata.count>=87 else {throw LinkError.invalid}
        var payload=metadata
        let oldLength=Int(payload.littleWord(26))
        payload.replaceSubrange(26..<(30+oldLength),with:[UInt8(utf8.count+1),0,0,0]+utf8+[0])
        let end:[UInt8]=[4,0,0,128,0,0]
        for unit in ["GuitarProc","FX1","Amp","FX2","FX3","FX4"] {
            guard let bytes=memoryUnits[unit] else {throw LinkError.invalid}
            payload+=bytes
            if unit != "GuitarProc" {payload+=end}
        }
        return payload+end+[2,0,0,128,0,0]
    }

    func command(_ key:String,_ value:Any)throws->[UInt32] {
        func symbol(_ s:String)throws->UInt32 {
            guard let n=symbols.firstIndex(of:s) else {throw LinkError.invalid}
            return UInt32(n)
        }
        let parts=key.components(separatedBy:".")
        let unit=parts[0]
        if parts.count==1,let asset=value as? String,
           (unit=="Amp" && asset.hasPrefix("THR") || Self.models[unit]?.contains(asset)==true) {
            return try [symbol(unit),symbol(asset)]
        }
        guard parts.count==2,Self.parameters[unit]?.contains(parts[1])==true,let number=value as? NSNumber else {throw LinkError.invalid}
        let v=number.floatValue
        if parts[1].hasSuffix("Enable") {
            guard v==0 || v==1 else {throw LinkError.invalid}
            return try [symbol(unit),symbol(parts[1]),3,UInt32(v)]
        }
        // The THR accepts a cabinet selection as an enum, not a float.
        // Float writes can be acknowledged while the cabinet stays unchanged.
        if parts[1]=="SpkSimType" {
            guard let index=UInt32(exactly:number.doubleValue),index<=16 else {throw LinkError.invalid}
            return try [symbol(unit),symbol(parts[1]),2,index]
        }
        let limit:ClosedRange<Float>=parts[1]=="Thresh" ? -96...0 : 0...1
        guard limit.contains(v) else {throw LinkError.invalid}
        return try [symbol(unit),symbol(parts[1]),4,v.bitPattern]
    }
    func matches(_ key:String,_ value:Any)->Bool{
        if let s=value as? String {return values[key] as? String == s}
        guard let a=values[key] as? NSNumber,let b=value as? NSNumber else {return false}
        return abs(a.doubleValue-b.doubleValue)<0.0001
    }
}
