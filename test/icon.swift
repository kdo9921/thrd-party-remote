// From the project root: swift test/icon.swift && node test/pack-icon.cjs
import Cocoa

private let rgb = CGColorSpace(name: CGColorSpace.sRGB)!
private func color(_ hex: Int, _ alpha: CGFloat = 1) -> CGColor {
    CGColor(srgbRed: CGFloat((hex >> 16) & 255)/255, green: CGFloat((hex >> 8) & 255)/255,
            blue: CGFloat(hex & 255)/255, alpha: alpha)
}

private func rect(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat, _ r: CGFloat = 0) -> CGPath {
    CGPath(roundedRect: CGRect(x:x, y:y, width:w, height:h), cornerWidth:r, cornerHeight:r, transform:nil)
}

private func drawIcon(pixels: Int) -> Data {
    let rep = NSBitmapImageRep(bitmapDataPlanes:nil, pixelsWide:pixels, pixelsHigh:pixels,
                                bitsPerSample:8, samplesPerPixel:4, hasAlpha:true, isPlanar:false,
                                colorSpaceName:.deviceRGB, bytesPerRow:0, bitsPerPixel:0)!
    let ctx = NSGraphicsContext(bitmapImageRep:rep)!.cgContext
    let scale = CGFloat(pixels)/1024
    ctx.translateBy(x:0,y:CGFloat(pixels))
    ctx.scaleBy(x:scale,y:-scale)
    ctx.setLineCap(.round)
    ctx.setLineJoin(.round)
    let small = pixels <= 64
    let tiny = pixels <= 32

    func fill(_ path: CGPath, _ hex: Int, _ alpha: CGFloat = 1) {
        ctx.addPath(path)
        ctx.setFillColor(color(hex,alpha))
        ctx.fillPath()
    }
    func stroke(_ path: CGPath, _ width: CGFloat, _ hex: Int, _ alpha: CGFloat = 1) {
        ctx.addPath(path)
        ctx.setLineWidth(width)
        ctx.setStrokeColor(color(hex,alpha))
        ctx.strokePath()
    }
    func shade(_ path: CGPath, _ stops: [Int], across: Bool = false) {
        let b = path.boundingBoxOfPath
        let g = CGGradient(colorsSpace:rgb, colors:stops.map {color($0)} as CFArray, locations:nil)!
        ctx.saveGState()
        ctx.addPath(path)
        ctx.clip()
        ctx.drawLinearGradient(g,start:b.origin,end:CGPoint(x:across ? b.maxX : b.minX,
                               y:across ? b.minY : b.maxY),options:[])
        ctx.restoreGState()
    }
    func halo(_ x: CGFloat, _ y: CGFloat, _ radius: CGFloat, _ hex: Int, _ opacity: CGFloat) {
        let g = CGGradient(colorsSpace:rgb, colors:[color(hex,opacity),color(hex,0)] as CFArray, locations:nil)!
        let p = CGPoint(x:x,y:y)
        ctx.drawRadialGradient(g,startCenter:p,startRadius:0,endCenter:p,endRadius:radius,options:[])
    }
    func shadow(_ dy: CGFloat, _ blur: CGFloat, _ opacity: CGFloat) {
        ctx.setShadow(offset:CGSize(width:0,height: -dy*scale),blur:blur*scale,color:color(0x21140d,opacity))
    }

    // Rounded enamel shell and the raised carrying handle.
    let shell = rect(86,117,852,803,178)
    ctx.saveGState()
    shadow(18,26,0.42)
    fill(shell,0x83532c)
    ctx.restoreGState()
    shade(shell,[0xfff5d7,0xf5d89c,0xd9b272,0x916335])
    let handle = rect(321,69,382,143,56)
    stroke(handle,small ? 42 : 35,0x574737)
    stroke(handle,small ? 24 : 27,0xb0a899)
    if !tiny {
        stroke(handle,15,0x4c4741)
        stroke(rect(321,63,382,143,56),9,0xfffef7)
    }

    ctx.saveGState()
    let front = rect(93,124,838,782,172)
    ctx.addPath(front)
    ctx.clip()
    shade(front,[0xfff3cd,0xf6dfaa,0xe3bd7b])
    shade(rect(88,231,848,95),[0xf9e3ac,0xffedc1,0xf4da9d,0xd6ae68])
    shade(rect(89,330,846,496),[0xc59753,0xf1cf88,0xffe8b3,0xfada94,0xe9c27d])
    shade(rect(87,818,850,96),[0xffedbe,0xf9dfa8,0xe8c88e,0xb48b54])
    if !tiny {
        shade(rect(89,312,846,26),[0x5b452e,0xfffcee,0xbeb8a9,0x564333])
        shade(rect(90,335,844,29),[0xab8041,0xd2a35c])
    } else {
        fill(rect(88,296,848,32),0xb99359)
    }

    // Alternate rows of punched Y vents. Reduce the count for small Dock sizes.
    let columns = pixels <= 16 ? 4 : (tiny ? 5 : (small ? 7 : (pixels <= 128 ? 9 : 11)))
    let rows = pixels <= 16 ? 2 : (tiny ? 3 : (small ? 4 : (pixels <= 128 ? 6 : 7)))
    let pitch = 748 / CGFloat(columns)
    let spacing = min(pitch*0.91,390/CGFloat(rows-1))
    let vents = CGMutablePath()
    for row in 0..<rows {
        let count = columns - row%2
        for column in 0..<count {
            let x = 512 + (CGFloat(column)-CGFloat(count-1)/2)*pitch
            let y = 575 + (CGFloat(row)-CGFloat(rows-1)/2)*spacing
            for a in [CGFloat.pi/2, -CGFloat.pi/6, -5*CGFloat.pi/6] {
                vents.move(to:CGPoint(x:x,y:y))
                vents.addLine(to:CGPoint(x:x+cos(a)*pitch*0.335,y:y+sin(a)*pitch*0.335))
            }
        }
    }
    let line = pitch * (tiny ? 0.265 : (small ? 0.225 : 0.192))
    if !tiny {
        ctx.saveGState()
        ctx.translateBy(x:0,y:3)
        stroke(vents,line+4,0xfff2c5,0.86)
        ctx.restoreGState()
        stroke(vents,line+2,0x9c703e)
    }
    ctx.saveGState()
    ctx.addPath(vents)
    ctx.setLineWidth(line)
    ctx.replacePathWithStrokedPath()
    ctx.clip()
    fill(front,0x1f1816)
    for x:CGFloat in [336,688] {
        halo(x,562,189,0xee4607,0.92)
        halo(x,582,109,0xffb126,1)
        halo(x,588,42,0xffed91,1)
    }
    ctx.restoreGState()

    // The controls sit on top of the cabinet, with the indicator nearest the left edge.
    let count = tiny ? 3 : 5
    let step:CGFloat = tiny ? 198 : 121
    for i in 0..<count {
        let x = (tiny ? 368.0 : 270.0) + CGFloat(i)*step
        let w:CGFloat = tiny ? 134 : 84
        let base = rect(x-w*0.59,220,w*1.18,43,21)
        ctx.saveGState()
        shadow(7,11,0.56)
        shade(base,[0x251f1b,0x544839,0x191311,0x3f372d,0x1a150f],across:true)
        ctx.restoreGState()
        shade(rect(x-w/2,151,w,98,19),[0x151110,0x393331,0x171517,0x0e0d0f,0x272422,0x121111],across:true)
        let cap = CGPath(ellipseIn:CGRect(x:x-w/2,y:143,width:w,height:43),transform:nil)
        shade(cap,[0x514a41,0x181516])
        if !tiny {
            stroke(cap,3,0x0e0e0d)
            let marker = CGMutablePath()
            let bias = CGFloat([0,-17,13,-8,20][i])
            marker.move(to:CGPoint(x:x,y:163))
            marker.addLine(to:CGPoint(x:x+bias,y:182))
            marker.addLine(to:CGPoint(x:x+bias,y:225))
            stroke(marker,small ? 13 : 8,0xfff5d5)
        }
    }
    let ledX:CGFloat = tiny ? 213 : 171
    let d:CGFloat = tiny ? 86 : 52
    let lamp = rect(ledX-d/2,211-d/2,d,d,d/2)
    stroke(lamp,small ? 17 : 10,0x594127)
    fill(lamp,0xe54c0a)
    halo(ledX,211,d*0.9,0xff7507,0.8)
    halo(ledX-4,205,d*0.4,0xfffbb0,1)
    if !tiny {
        let jack = rect(821,187,63,49,25)
        shade(jack,[0x655032,0xefe8ce,0x837053])
        fill(rect(829,193,47,35,17),0x241e1a)
        shade(rect(837,198,31,24,12),[0x080707,0x524439])
    }
    ctx.restoreGState()
    stroke(front,4,0xfff9d7,0.5)
    ctx.flush()
    return rep.representation(using:.png,properties:[:])!
}

let dir = URL(fileURLWithPath:"build/Studio.iconset",isDirectory:true)
try FileManager.default.createDirectory(at:dir,withIntermediateDirectories:true)
for size in [16,32,128,256,512] {
    for factor in [1,2] {
        let name = "icon_\(size)x\(size)" + (factor == 1 ? "" : "@2x") + ".png"
        try drawIcon(pixels:size*factor).write(to:dir.appendingPathComponent(name))
    }
}
