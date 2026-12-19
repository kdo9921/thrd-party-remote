import Foundation
typealias Fields = [String:Any]
struct Tone {
    let symbols:[String]
    let values:Fields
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
    init(_ raw:[UInt8]) throws {
        let url=FileManager.default.urls(for:.applicationSupportDirectory,in:.userDomainMask)[0].appendingPathComponent("CachedTHRSymbolTable")
        guard let data=try? Data(contentsOf:url), data.count>8 else {throw LinkError.invalid}
        let count=Int(data[0])+256*Int(data[1])
        guard count>300,8+count*12<data.count else {throw LinkError.invalid}
        let table=data.dropFirst(8+count*12).split(separator:0,omittingEmptySubsequences:false).map {String(decoding:$0,as:UTF8.self)}
        guard table.count>=count else {throw LinkError.invalid}
        symbols=table
        func word(_ i:Int)->Int {Int(raw[i])+256*Int(raw[i+1])}
        func id(_ i:Int)throws->String {
            let k=word(i)
            guard k<count else {throw LinkError.invalid}
            return table[k]
        }
        guard raw.count>128,word(0)==1,word(4)==raw.count-8,Array(raw[40..<44])==Array("PSRP".utf8),word(50)<=64 else {throw LinkError.invalid}
        var result:Fields=["name":String(decoding:raw[54..<(54+word(50))].prefix(while:{$0 != 0}),as:UTF8.self)]
        var i=110+word(50)
        guard Array(raw[(i-4)..<i])==Array("TRTG".utf8) else {throw LinkError.invalid}
        while i+6<=raw.count {
            if [2,4].contains(word(i)){i+=6;continue}
            guard word(i)==3,i+30<=raw.count else {throw LinkError.invalid}
            let unit=try id(i+6),asset=try id(i+16),n=word(i+26)
            i+=30
            guard i+10*n<=raw.count else {throw LinkError.invalid}
            if Self.units.contains(unit) {
                result[unit]=asset
                for offset in stride(from:i,to:i+10*n,by:10){
                    let key=try id(offset).replacingOccurrences(of:"State",with:"")
                    guard Self.parameters[unit]?.contains(key)==true else {continue}
                    let v=UInt32(word(offset+6)) | (UInt32(word(offset+8))<<16)
                    let number=word(offset+4)==3 ? Float(bitPattern:v) : Float(v)
                    guard number.isFinite else {throw LinkError.invalid}
                    result[unit+"."+key]=Double(number)
                }
            }
            i+=10*n
        }
        guard i==raw.count, result["GuitarProc"] as? String=="Y2GuitarFlow",
              result["FX1"] as? String=="RedComp",Self.units.allSatisfy({result[$0] != nil}),
              Self.parameters["Amp"]!.allSatisfy({result["Amp."+$0] != nil}) else {throw LinkError.invalid}
        values=result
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
        let limit:ClosedRange<Float>=parts[1]=="Thresh" ? -96...0 : 0...(parts[1]=="SpkSimType" ? 16:1)
        guard limit.contains(v) else {throw LinkError.invalid}
        return try [symbol(unit),symbol(parts[1]),4,v.bitPattern]
    }
    func matches(_ key:String,_ value:Any)->Bool{
        if let s=value as? String {return values[key] as? String == s}
        guard let a=values[key] as? NSNumber,let b=value as? NSNumber else {return false}
        return abs(a.doubleValue-b.doubleValue)<0.0001
    }
}
