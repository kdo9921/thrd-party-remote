import Cocoa
import Security

private struct ChatAccount:Codable {
    let client,subject,email:String
    var idToken,access,refresh:String
    var expiry:Date
    var scopes:[String]
    var enabled:Bool { !access.isEmpty && scopes.contains(LoginAttempt.permission) }

    mutating func renew(_ json:ChatObject) throws {
        guard let token=json["access_token"] as? String,!token.isEmpty,
              let seconds=json["expires_in"] as? Double, seconds>0 else {throw DesignerError.auth}
        access=token
        expiry=Date().addingTimeInterval(seconds)
        if let replacement=json["refresh_token"] as? String,!replacement.isEmpty {refresh=replacement}
        if let grant=json["scope"] as? String {scopes=grant.components(separatedBy:" ")}
    }
    mutating func clear(){
        access="";refresh="";idToken="";scopes=[]
    }
}

private struct ChatAccounts:Codable {
    var accounts:[ChatAccount]=[]
    var current:Int?
    var welcomed=false
    static let query:[String:Any]=[
        kSecClass as String:kSecClassGenericPassword,
        kSecAttrService as String:"local.mythr.studio.chatgpt",
        kSecAttrAccount as String:"tone-designer"
    ]
    static func load() throws -> Self {
        var request=query
        request[kSecReturnData as String]=true
        var item:CFTypeRef?
        let status=SecItemCopyMatching(request as CFDictionary,&item)
        if status==errSecItemNotFound {return Self()}
        guard status==errSecSuccess,let data=item as? Data,
              let store=try? JSONDecoder().decode(Self.self,from:data) else {throw DesignerError.storage}
        return store
    }
    func save() throws {
        let data=try JSONEncoder().encode(self)
        let update=[kSecValueData as String:data]
        var status=SecItemUpdate(Self.query as CFDictionary,update as CFDictionary)
        if status==errSecItemNotFound {
            var add=Self.query
            add[kSecAttrAccessible as String]=kSecAttrAccessibleWhenUnlockedThisDeviceOnly
            add[kSecValueData as String]=data
            status=SecItemAdd(add as CFDictionary,nil)
        }
        guard status==errSecSuccess else {throw DesignerError.storage}
    }
    func display(_ warning:String="") -> ChatObject {
        let labels=accounts.enumerated().map{i,a in "\(a.email) · \(i+1)"}
        let enabled=current.map{accounts[$0].enabled} ?? false
        return ["accounts":labels,"current":current ?? -1,"enabled":enabled,
                "connected":current.map{!accounts[$0].access.isEmpty} ?? false,
                "welcome":enabled && !welcomed,"warning":warning]
    }
}

private final class ChatTransport:NSObject,URLSessionTaskDelegate {
    func urlSession(_ session:URLSession,task:URLSessionTask,willPerformHTTPRedirection response:HTTPURLResponse,
                    newRequest request:URLRequest,completionHandler:@escaping (URLRequest?)->Void){completionHandler(nil)}
}

// Maintain the account's server order. Only pass public model names and IDs to WebKit.
struct ToneModels {
    let choices:[[String:String]]

    init(_ catalog:ChatObject) {
        var seen=Set<String>()
        let models=catalog["models"] as? [ChatObject] ?? []
        choices=models.compactMap { entry in
            guard entry["visibility"] as? String=="list",
                  let slug=entry["slug"] as? String,
                  !slug.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty,
                  seen.insert(slug).inserted else {return nil}
            let name=(entry["display_name"] as? String)?.trimmingCharacters(in:.whitespacesAndNewlines) ?? ""
            return ["slug":slug,"name":name.isEmpty ? slug : name]
        }
    }

    func resolve(_ selected:String) -> String? {
        if selected.isEmpty {return choices.first?["slug"]}
        return choices.contains(where:{$0["slug"]==selected}) ? selected : nil
    }
}

enum TonePrompt {
    // Keep this first message stable across requests, languages and refinements.
    static func body(model:String,catalog:String,input:String) throws -> Data {
        let instructions="""
        Design guitar tones for a Yamaha THR-II. Return one JSON object without Markdown.
        The user supplies responseLanguage, guitar, pickup, base, previousRequest and request.
        Use request as the current goal and previousRequest as context for refinements.
        Approximate the requested song, player or mood without claiming to have heard any audio.

        Return {"name":"short tone title","reason":"brief explanation and playing tip","changes":{}}.
        Write reason in responseLanguage. Keep name within 63 UTF-8 bytes.
        Include only changed blocks in changes. Follow the block names and value types in base.
        Omit unchanged knobs. When switching effect models, specify all knobs for the new model.
        Use a boolean for enabled. Set knobs from 0 to 10 in tenths, except Thresh in dB from -96 to 0.
        For a new sound, pair an amp with a suitable cabinet and effects. Keep Master and compressor Level moderate.
        For refinements, preserve any settings the user asks to keep.
        Do not include tools, commands, memory slots or extra fields.

        The amp and cabinet keys below are exact THR names. Their values are tonal references only.
        Use an amp key for changes.amp.model and a cabinet key as the string changes.cabinet.
        For example, {"amp":{"model":"Classic Lead"},"cabinet":"British 4×12"} is a valid changes object.
        Each effect maps its model names to the available knob names.

        THR-II catalog
        \(catalog)
        """
        let messages=[
            ["role":"developer","content":instructions],
            ["role":"user","content":input]
        ]
        return try JSONSerialization.data(withJSONObject:[
            "model":model,"store":false,"stream":true,"input":messages])
    }
}

struct ToneStream {
    var text=""
    mutating func receive(_ line:String) throws -> String? {
        guard line.hasPrefix("data:") else {return nil}
        guard let event=(try? JSONSerialization.jsonObject(with:Data(line.dropFirst(5).utf8))) as? ChatObject else {throw DesignerError.invalid}
        switch event["type"] as? String {
        case "response.output_text.delta":
            text += event["delta"] as? String ?? ""
            if text.utf8.count>16384 {throw DesignerError.invalid}
        case "response.completed":
            guard !text.isEmpty else {throw DesignerError.invalid}
            return text
        case "error","response.failed","response.incomplete","response.refusal.delta":throw DesignerError.invalid
        default:break
        }
        return nil
    }
}

@MainActor
final class ChatGPT {
    private let session=URLSession(configuration:.ephemeral,delegate:ChatTransport(),delegateQueue:nil)
    private var pending:Task<Void,Never>?
    private var browser:BrowserLogin?
    private var host:String {
        let key="toneDesignerHost"
        if let id=UserDefaults.standard.string(forKey:key){return id}
        let id="urn:uuid:"+UUID().uuidString.lowercased()
        UserDefaults.standard.set(id,forKey:key)
        return id
    }
    func handle(_ action:String,_ args:ChatObject,_ reply:@escaping(Any?,String?)->Void){
        if action=="aiUsage" {
            reply(NSWorkspace.shared.open(URL(string:"https://chatgpt.com/settings/usage")!),nil)
            return
        }
        if action=="aiCancel" {
            browser?.cancel()
            pending?.cancel()
            reply(true,nil)
            return
        }
        guard pending==nil else {reply(nil,DesignerError.busy.message);return}
        pending=Task {
            defer {pending=nil;browser=nil}
            do {
                try Task.checkCancellation()
                let value=try await perform(action,args)
                try Task.checkCancellation()
                reply(value,nil)
            }catch{
                let failure=Task.isCancelled ? DesignerError.cancelled : (error as? DesignerError ?? .service)
                reply(nil,failure.message)
            }
        }
    }
    private func check(_ response:URLResponse) throws {
        switch (response as? HTTPURLResponse)?.statusCode {
        case 200: break
        case 401:throw DesignerError.auth
        case 403:throw DesignerError.plan
        case 429:throw DesignerError.limit
        default:throw DesignerError.service
        }
    }
    private func request(_ url:String, form:[String:String]?=nil,bearer:String?=nil) async throws -> ChatObject {
        var req=URLRequest(url:URL(string:url)!,timeoutInterval:20)
        if let form {
            req.httpMethod="POST"
            req.setValue("application/x-www-form-urlencoded",forHTTPHeaderField:"Content-Type")
            req.httpBody=Data(LoginAttempt.form(form).utf8)
        }
        if let bearer {req.setValue("Bearer "+bearer,forHTTPHeaderField:"Authorization")}
        let (data,response)=try await session.data(for:req)
        if (response as? HTTPURLResponse)?.statusCode==400, form != nil {throw DesignerError.auth}
        try check(response)
        if data.isEmpty {return [:]}
        guard let json=try JSONSerialization.jsonObject(with:data) as? ChatObject else {throw DesignerError.service}
        return json
    }
    private func login(_ saved:ChatAccount?) async throws -> ChatAccount {
        let attempt=LoginAttempt(), flow=try BrowserLogin()
        browser=flow
        let grant=try await flow.start(attempt,host:host,client:saved?.client,hint:saved?.idToken.isEmpty==false ? saved?.idToken : nil)
        try Task.checkCancellation()
        let response=try await request(LoginAttempt.issuer+"/api/accounts/oauth/token",form:[
            "grant_type":"authorization_code","client_id":grant.client,"resource":LoginAttempt.resource,
            "code":grant.code,"redirect_uri":grant.redirect,"code_verifier":attempt.verifier])
        guard let token=response["id_token"] as? String else {throw DesignerError.auth}
        let jwks=try await request(LoginAttempt.issuer+"/.well-known/jwks.json")
        let (subject,email)=try attempt.verify(token,client:grant.client,jwks:jwks["keys"] as? [ChatObject] ?? [])
        guard saved==nil || saved?.subject==subject else {throw DesignerError.auth}
        var account=ChatAccount(client:grant.client,subject:subject,email:email,idToken:token,access:"",refresh:"",expiry:Date(),scopes:[])
        try account.renew(response)
        return account
    }
    private func revoke(_ profile:ChatAccount) async -> Bool {
        guard !profile.refresh.isEmpty else {return false}
        for i in 0...1 {
            do {
                _=try await request(LoginAttempt.issuer+"/api/accounts/oauth/revoke",form:[
                    "token":profile.refresh,"token_type_hint":"refresh_token","client_id":profile.client])
                return true
            }catch{
                if i==0 {try? await Task.sleep(nanoseconds:600_000_000)}
            }
        }
        return false
    }
    private func perform(_ action:String,_ args:ChatObject) async throws -> Any {
        var store=try ChatAccounts.load()
        let i=args["index"] as? Int ?? -1
        switch action {
        case "aiStatus":return store.display()
        case "aiWelcome":store.welcomed=true
        case "aiLogin":
            guard i == -1 || store.accounts.indices.contains(i) else {throw DesignerError.auth}
            let profile=try await login(i == -1 ? nil : store.accounts[i])
            if let j=store.accounts.firstIndex(where:{$0.client==profile.client}){
                guard store.accounts[j].subject==profile.subject else {throw DesignerError.auth}
                store.accounts[j]=profile
                store.current=j
            } else {
                store.current=store.accounts.count
                store.accounts.append(profile)
            }
        case "aiSelect":
            guard store.accounts.indices.contains(i) else {throw DesignerError.auth}
            store.current=i
        case "aiLogout":
            guard let j=store.current else {throw DesignerError.auth}
            let revoked=await revoke(store.accounts[j])
            store.accounts[j].clear()
            try store.save()
            return store.display(revoked ? "" : localized("Mac에서 로그아웃했습니다. 원격 해제는 확인되지 않았습니다. ChatGPT 설정에서 연결을 확인하세요.","Signed out on this Mac. Check ChatGPT settings to confirm that access was revoked."))
        case "aiModels","aiGenerate":
            guard let j=store.current,j==i,store.accounts[j].enabled else {throw DesignerError.plan}
            if store.accounts[j].expiry.timeIntervalSinceNow<120 {
                let account=store.accounts[j]
                guard !account.refresh.isEmpty else {throw DesignerError.auth}
                let response=try await request(LoginAttempt.issuer+"/api/accounts/oauth/token",form:[
                    "grant_type":"refresh_token","client_id":account.client,
                    "refresh_token":account.refresh,"resource":LoginAttempt.resource])
                try store.accounts[j].renew(response)
                try store.save()
            }
            guard store.accounts[j].enabled else {throw DesignerError.plan}
            let token=store.accounts[j].access
            let catalog=try await request(LoginAttempt.resource+"/models",bearer:token)
            let models=ToneModels(catalog)
            if action=="aiModels" {return models.choices}

            // Recheck access immediately before generation. A removed model must
            // never cause a silent request to another model.
            guard let input=args["input"] as? String,
                  let gear=args["catalog"] as? String,!gear.isEmpty,
                  input.utf8.count+gear.utf8.count<=24000,
                  let selection=args["model"] as? String else {throw DesignerError.invalid}
            var response:ChatObject=["models":models.choices]
            guard let model=models.resolve(selection) else {return response}
            try Task.checkCancellation()
            let body=try TonePrompt.body(model:model,catalog:gear,input:input)
            response["result"]=try await generate(body,token:token)
            return response
        default:throw DesignerError.invalid
        }
        try store.save()
        return store.display()
    }
    private func generate(_ body:Data,token:String) async throws -> String {
        var req=URLRequest(url:URL(string:LoginAttempt.resource+"/responses")!,timeoutInterval:90)
        req.httpMethod="POST"
        req.setValue("Bearer "+token,forHTTPHeaderField:"Authorization")
        req.setValue("application/json",forHTTPHeaderField:"Content-Type")
        req.setValue("text/event-stream",forHTTPHeaderField:"Accept")
        req.httpBody=body
        let (bytes,response)=try await session.bytes(for:req)
        defer {bytes.task.cancel()}
        try check(response)
        var stream=ToneStream()
        for try await line in bytes.lines {
            try Task.checkCancellation()
            if let output=try stream.receive(line){return output}
        }
        throw DesignerError.invalid
    }
}
