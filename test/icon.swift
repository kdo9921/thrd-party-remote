import Cocoa
let dir="build/Studio.iconset"
try FileManager.default.createDirectory(atPath:dir,withIntermediateDirectories:true)
for s in [16,32,128,256,512] {
    for mult in [1,2] {
        let px=s*mult
        let rep=NSBitmapImageRep(bitmapDataPlanes:nil,pixelsWide:px,pixelsHigh:px,bitsPerSample:8,samplesPerPixel:4,hasAlpha:true,isPlanar:false,colorSpaceName:.deviceRGB,bytesPerRow:0,bitsPerPixel:0)!
        NSGraphicsContext.current=NSGraphicsContext(bitmapImageRep:rep)
        let ctx=NSGraphicsContext.current!.cgContext
        ctx.scaleBy(x:CGFloat(px)/100,y:CGFloat(px)/100)
        let outline=NSBezierPath(roundedRect:NSRect(x:6,y:6,width:88,height:88),xRadius:21,yRadius:21)
        NSGradient(starting:NSColor(white:0.09,alpha:1),ending:NSColor(white:0.22,alpha:1))!.draw(in:outline,angle:90)
        NSColor(white:0.3,alpha:1).setStroke()
        outline.stroke()
        let gold=NSColor(red:1,green:0.73,blue:0.38,alpha:1)
        gold.setStroke()
        let rim=NSBezierPath(roundedRect:NSRect(x:15,y:24,width:70,height:53),xRadius:6,yRadius:6)
        rim.lineWidth=2
        rim.stroke()
        gold.setFill()
        NSBezierPath(roundedRect:NSRect(x:15,y:24,width:70,height:17),xRadius:4,yRadius:4).fill()
        NSColor(white:0.07,alpha:1).setFill()
        for i in 0..<5 {
            let dial=NSBezierPath(ovalIn:NSRect(x:22+12*i,y:28,width:8,height:8))
            dial.fill()
        }
        let attrs:[NSAttributedString.Key:Any]=[.font:NSFont(name:"HelveticaNeue-BoldItalic",size:23) ?? NSFont.boldSystemFont(ofSize:22),.foregroundColor:NSColor.white]
        ("THR" as NSString).draw(at:NSPoint(x:25,y:45),withAttributes:attrs)
        let name="icon_\(s)x\(s)"+(mult==1 ? "" : "@2x")+".png"
        try rep.representation(using:.png,properties:[:])!.write(to:URL(fileURLWithPath:dir+"/"+name))
    }
}
