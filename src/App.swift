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
    private func customLabels() -> String {
        let url = storage.appendingPathComponent("custom-labels.json")
        guard let info = try? url.resourceValues(forKeys:[.isRegularFileKey,.fileSizeKey]),
              info.isRegularFile == true, let size = info.fileSize, size <= 64 * 1024 else {return ""}
        return (try? String(contentsOf:url,encoding:.utf8)) ?? ""
    }
    private func customLogos() -> [String:String] {
        let dir = storage.appendingPathComponent("logos", isDirectory:true)
        let keys: Set<URLResourceKey> = [.isRegularFileKey, .isSymbolicLinkKey, .fileSizeKey]
        guard let folder = try? dir.resourceValues(forKeys:[.isDirectoryKey, .isSymbolicLinkKey]),
              folder.isDirectory == true, folder.isSymbolicLink == false,
              let files = try? FileManager.default.contentsOfDirectory(at:dir, includingPropertiesForKeys:Array(keys),
                  options:.skipsHiddenFiles) else {return [:]}
        var images = [String:String](), remaining = 2 * 1024 * 1024
        for file in files.sorted(by: { $0.lastPathComponent < $1.lastPathComponent })
            where file.pathExtension.lowercased() == "svg" {
            if images.count >= 64 {break}
            guard let info = try? file.resourceValues(forKeys:keys),
                  info.isRegularFile == true, info.isSymbolicLink == false,
                  let size = info.fileSize, (1...262144).contains(size), size <= remaining,
                  let data = try? Data(contentsOf:file), data.count == size else {continue}
            images[file.deletingPathExtension().lastPathComponent] = data.base64EncodedString()
            remaining -= size
        }
        return images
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
        let language = WKUserScript(source:"window.thrLanguage = '\(AppLanguage.code)'",
                                    injectionTime:.atDocumentStart,forMainFrameOnly:true)
        config.userContentController.addUserScript(language)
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
            (appName,[
                (localized(appName+" 정보","About "+appName),"showAbout:",""),
                (localized(appName+" 종료","Quit "+appName),"terminate:","q")
            ]),
            (localized("편집","Edit"),[
                (localized("실행 취소","Undo"),"undo:","z"),
                (localized("다시 실행","Redo"),"redo:","Z"),
                (localized("잘라내기","Cut"),"cut:","x"),
                (localized("복사","Copy"),"copy:","c"),
                (localized("붙여넣기","Paste"),"paste:","v"),
                (localized("모두 선택","Select All"),"selectAll:","a")
            ]),
            (localized("윈도우","Window"),[
                (localized("최소화","Minimize"),"performMiniaturize:","m"),
                (localized("닫기","Close"),"performClose:","w")
            ])
        ] {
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
        NSApp.orderFrontStandardAboutPanel(options:[.applicationName:appName])
    }
    private var dirty = false, writing = false
    private func canClose() -> Bool {
        if writing {return false}
        if !dirty { return true }
        let alert = NSAlert()
        alert.messageText = localized("저장하지 않은 변경 사항이 있습니다.","You have unsaved changes.")
        alert.addButton(withTitle:localized("돌아가기","Go Back"))
        alert.addButton(withTitle:localized("저장하지 않고 종료","Quit Without Saving"))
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
              let args = message.body as? [String:Any], let action = args["action"] as? String else {reply(nil,localized("요청 오류","Invalid request."));return}
        let file = storage.appendingPathComponent("library.json")
        switch action {
        case "aiStatus","aiLogin","aiSelect","aiWelcome","aiLogout","aiCancel","aiModels","aiGenerate","aiUsage":
            chat.handle(action,args,reply)
        case "dirty": dirty = args["value"] as? Bool ?? false; reply(true,nil)
        case "open":
            let panel = NSOpenPanel()
            panel.beginSheetModal(for:window) { result in
                guard result == .OK, let url = panel.url else {reply(false,nil);return}
                do {
                    guard ["thrl6p"].contains(url.pathExtension.lowercased()),
                          (try url.resourceValues(forKeys:[.fileSizeKey]).fileSize ?? 0) < 1_000_000 else {reply(nil,localized("1MB 이하의 THRL6P 파일을 선택하세요.","Choose a THRL6P file smaller than 1 MB."));return}
                    reply(try String(contentsOf:url,encoding:.utf8),nil)
                } catch {reply(nil,error.localizedDescription)}
            }
        case "export":
            guard let text = args["data"] as? String else {reply(nil,localized("파일 오류","Invalid file."));return}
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
                reply(["factory":factory,"local":local,"favorites":favorites,"customLabels":customLabels(),
                       "customLogos":customLogos()],nil)
            }catch{reply(nil,error.localizedDescription)}
        case "favorites":
            guard let keys=args["keys"] as? [String] else {reply(nil,localized("즐겨찾기 저장 오류","Could not save favorites."));return}
            UserDefaults.standard.set(keys,forKey:"favoritePresets")
            reply(true,nil)
        case "save":
            do {
                guard let json=args["data"] as? String else {throw LinkError.invalid}
                try FileManager.default.createDirectory(at:storage,withIntermediateDirectories:true)
                try json.write(to:file,atomically:true,encoding:.utf8)
                // Remove the star only after the updated library is safely on disk.
                if let key=args["removeFavorite"] as? String, key.hasPrefix("local:"),
                   let keys=UserDefaults.standard.stringArray(forKey:"favoritePresets"), keys.contains(key) {
                    UserDefaults.standard.set(keys.filter{$0 != key},forKey:"favoritePresets")
                }
                reply(true,nil)
            }catch{reply(nil,error.localizedDescription)}
        case "read","adjust","status","memories","recall","assign","outputs","setOutput":
            let write=["adjust","recall","assign"].contains(action)
            guard !writing else {reply(nil,localized("적용 중입니다.","Applying changes."));return}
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
                        reply(nil,(error as? LinkError)?.message ?? error.localizedDescription)
                    }
                }
            }
        default: reply(nil,localized("지원하지 않는 요청입니다.","Unsupported request."))
        }
    }
    private let chat = ChatGPT()
    private let device=Device()
}
