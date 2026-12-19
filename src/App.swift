import Cocoa
import WebKit
import UniformTypeIdentifiers

@main final class Studio: NSObject, NSApplicationDelegate, WKScriptMessageHandlerWithReply, NSWindowDelegate {
    var window: NSWindow!
    var view: WKWebView!
    private let io = DispatchQueue(label:"studio.device")
    private let appName = Bundle.main.object(forInfoDictionaryKey:"CFBundleName") as? String ?? ProcessInfo.processInfo.processName
    // Keep existing user libraries, memory backups and window settings across the rename.
    private var storage: URL {
        FileManager.default.urls(for:.applicationSupportDirectory,in:.userDomainMask)[0].appendingPathComponent("My THR Remote")
    }
    static func main() {
        let app = NSApplication.shared
        let studio = Studio()
        app.setActivationPolicy(.regular)
        app.delegate = studio
        withExtendedLifetime(studio) {app.run()}
    }
    func applicationDidFinishLaunching(_ notification: Notification) {
        let config = WKWebViewConfiguration()
        config.userContentController.addScriptMessageHandler(self,contentWorld:.page,name:"studio")
        let frame = NSScreen.main?.visibleFrame.size ?? NSSize(width:1350,height:850)
        let size = NSSize(width:min(1350,frame.width*0.96),height:min(856,frame.height-54))
        window = NSWindow(contentRect:NSRect(origin:.zero,size:size),styleMask:[.titled,.closable,.miniaturizable,.resizable],backing:.buffered,defer:false)
        window.appearance = NSAppearance(named:.darkAqua)
        window.title = appName
        window.backgroundColor = NSColor(white:0.075,alpha:1)
        window.minSize = NSSize(width:960,height:640)
        window.isReleasedWhenClosed = false
        window.delegate = self
        window.center()
        window.setFrameAutosaveName("THR Studio")
        view = WKWebView(frame:NSRect(origin:.zero,size:size),configuration:config)
        view.underPageBackgroundColor = window.backgroundColor
        window.contentView = view
        let menu = NSMenu()
        for (name,items) in [
            (appName,[(appName+" 정보","showAbout:",""),(appName+" 종료","terminate:","q")]),
            ("편집",[("실행 취소","undo:","z"),("다시 실행","redo:","Z"),("잘라내기","cut:","x"),("복사","copy:","c"),("붙여넣기","paste:","v"),("모두 선택","selectAll:","a")]),
            ("윈도우",[("최소화","performMiniaturize:","m"),("닫기","performClose:","w")])] {
            let sub = NSMenu(title:name)
            let item = NSMenuItem()
            menu.addItem(item)
            item.submenu = sub
            for (label,action,key) in items { sub.addItem(withTitle:label,action:NSSelectorFromString(action),keyEquivalent:key) }
        }
        NSApp.mainMenu = menu
        let dir = Bundle.main.resourceURL!.appendingPathComponent("web")
        view.loadFileURL(dir.appendingPathComponent("index.html"),allowingReadAccessTo:dir)
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps:true)
    }
    @objc private func showAbout(_ sender:Any?) {
        let paragraph = NSMutableParagraphStyle()
        paragraph.alignment = .center
        let tagline = NSAttributedString(string:"프리셋을 고르는 게 불편해서 손보다가\n다른 기능도 하나둘 고쳐 봤습니다.",attributes:[
            .font:NSFont.systemFont(ofSize:12), .paragraphStyle:paragraph
        ])
        NSApp.orderFrontStandardAboutPanel(options:[.applicationName:appName,.credits:tagline])
    }
    private var dirty = false, writing = false
    private func canClose() -> Bool {
        if writing {return false}
        if !dirty { return true }
        let alert = NSAlert()
        alert.messageText = "저장하지 않은 변경 사항이 있습니다."
        alert.addButton(withTitle:"돌아가기")
        alert.addButton(withTitle:"저장하지 않고 종료")
        return alert.runModal() == .alertSecondButtonReturn
    }
    func windowShouldClose(_ sender: NSWindow) -> Bool {
        if !canClose() {return false}
        dirty = false
        return true
    }
    func applicationShouldTerminate(_ sender:NSApplication) -> NSApplication.TerminateReply {canClose() ? .terminateNow : .terminateCancel}
    func applicationShouldTerminateAfterLastWindowClosed(_ sender:NSApplication) -> Bool {true}

    func userContentController(_ controller:WKUserContentController, didReceive message:WKScriptMessage, replyHandler reply:@escaping (Any?,String?)->Void) {
        guard message.frameInfo.isMainFrame, message.frameInfo.request.url?.standardizedFileURL == Bundle.main.resourceURL?.appendingPathComponent("web/index.html").standardizedFileURL,
              let args = message.body as? [String:Any], let action = args["action"] as? String else {reply(nil,"요청 오류");return}
        let file = storage.appendingPathComponent("library.json")
        switch action {
        case "aiStatus","aiLogin","aiSelect","aiWelcome","aiLogout","aiCancel","aiGenerate","aiUsage":
            chat.handle(action,args,reply)
        case "dirty": dirty = args["value"] as? Bool ?? false; reply(true,nil)
        case "open":
            let panel = NSOpenPanel()
            panel.beginSheetModal(for:window) { result in
                guard result == .OK, let url = panel.url else {reply(false,nil);return}
                do {
                    guard ["thrl6p"].contains(url.pathExtension.lowercased()),
                          (try url.resourceValues(forKeys:[.fileSizeKey]).fileSize ?? 0) < 1_000_000 else {reply(nil,"1MB 이하의 THRL6P 파일을 선택하세요.");return}
                    reply(try String(contentsOf:url,encoding:.utf8),nil)
                } catch {reply(nil,error.localizedDescription)}
            }
        case "export":
            guard let text = args["data"] as? String else {reply(nil,"파일 오류");return}
            let panel = NSSavePanel()
            panel.allowedContentTypes=[UTType(filenameExtension:"thrl6p") ?? .data]
            panel.nameFieldStringValue = (args["name"] as? String ?? "Tone").replacingOccurrences(of:"/",with:"-")+".thrl6p"
            panel.beginSheetModal(for:window) { result in
                guard result == .OK, let url = panel.url else {reply(false,nil);return}
                do {try text.write(to:url,atomically:true,encoding:.utf8); reply(true,nil)}
                catch {reply(nil,error.localizedDescription)}
            }
        case "init":
            do {
                let dir=URL(fileURLWithPath:"/Applications/THR Remote.app/Contents/Resources")
                let files=(try? FileManager.default.contentsOfDirectory(at:dir,includingPropertiesForKeys:nil)) ?? []
                let factory=files.filter{$0.pathExtension=="thrl6p"}.sorted{$0.lastPathComponent.localizedStandardCompare($1.lastPathComponent) == .orderedAscending}.compactMap{try? String(contentsOf:$0,encoding:.utf8)}
                let local=FileManager.default.fileExists(atPath:file.path) ? try String(contentsOf:file,encoding:.utf8) : "[]"
                let favorites=UserDefaults.standard.stringArray(forKey:"favoritePresets") ?? []
                reply(["factory":factory,"local":local,"favorites":favorites],nil)
            }catch{reply(nil,error.localizedDescription)}
        case "favorites":
            guard let keys=args["keys"] as? [String] else {reply(nil,"즐겨찾기 저장 오류");return}
            UserDefaults.standard.set(keys,forKey:"favoritePresets")
            reply(true,nil)
        case "save":
            do {
                guard let json=args["data"] as? String else {throw LinkError.invalid}
                try FileManager.default.createDirectory(at:storage,withIntermediateDirectories:true)
                try json.write(to:file,atomically:true,encoding:.utf8)
                reply(true,nil)
            }catch{reply(nil,error.localizedDescription)}
        case "read","adjust","status","memories","recall","assign","outputs","setOutput":
            let write=["adjust","recall","assign"].contains(action)
            guard !writing else {reply(nil,"적용 중입니다.");return}
            if write {writing=true}
            let directory=storage.appendingPathComponent("Memory Backups")
            io.async { [self] in
                do {
                    let result:Any
                    switch action {
                    case "outputs": result=try device.outputs()
                    case "setOutput":
                        guard let name=args["channel"] as? String,let channel=OutputChannel(rawValue:name),
                              let ticks=args["ticks"] as? Int,let expected=args["expected"] as? NSNumber,
                              (0...1).contains(expected.doubleValue) else {throw LinkError.invalid}
                        result=try device.setOutput(channel,ticks:ticks,expected:expected.floatValue)
                    case "status": result=device.status()
                    case "read": result=try device.read()
                    case "adjust":
                        guard let target=args["target"] as? Fields else {throw LinkError.invalid}
                        result=try device.apply(target)
                    case "memories": result=try device.memories()
                    case "recall","assign":
                        guard let slot=args["slot"] as? UInt32,slot<5 else {throw LinkError.invalid}
                        if action=="recall" {result=try device.recall(slot);break}
                        guard args["confirmed"] as? Bool == true,let target=args["target"] as? Fields,
                              let name=args["name"] as? String,let backup=args["backup"] as? String
                              else {throw LinkError.invalid}
                        try device.assign(slot,name:name,target:target) {
                            try FileManager.default.createDirectory(at:directory,withIntermediateDirectories:true)
                            let filename="THR-\(slot+1)-\(Int(Date().timeIntervalSince1970)).thrl6p"
                            try backup.write(to:directory.appendingPathComponent(filename),atomically:true,encoding:.utf8)
                        }
                        result=true
                    default: throw LinkError.invalid
                    }
                    DispatchQueue.main.async {
                        if write {self.writing=false}
                        reply(result,nil)
                    }
                }catch{
                    DispatchQueue.main.async {
                        if write {self.writing=false}
                        reply(nil,(error as? LinkError)?.rawValue ?? error.localizedDescription)
                    }
                }
            }
        default: reply(nil,"지원하지 않는 요청입니다.")
        }
    }
    private let chat = ChatGPT()
    private let device=Device()
}
