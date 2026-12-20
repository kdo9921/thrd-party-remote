import Cocoa
import CryptoKit
import Network
import Security

enum DesignerError: Error {
    case auth, denied, callback, timeout, storage, plan, limit, service, invalid, busy, cancelled

    var message: String {
        switch self {
        case .auth:
            return localized("ChatGPT 인증을 확인하지 못했습니다. 다시 로그인해 주세요.",
                             "Could not verify your ChatGPT sign-in. Sign in again.")
        case .denied:
            return localized("로그인이 취소되었거나 ChatGPT 플랜 사용이 허용되지 않았습니다.",
                             "Sign-in was canceled or access to your ChatGPT plan was denied.")
        case .callback:
            return localized("로그인 연결에 실패했습니다. 기본 브라우저에서 다시 시도하세요.",
                             "Could not connect for sign-in. Try again in your default browser.")
        case .timeout:
            return localized("로그인 시간이 지났습니다. 다시 시도하세요.",
                             "Sign-in timed out. Try again.")
        case .storage:
            return localized("키체인에 접근하지 못했습니다. 이 앱의 키체인 접근을 확인하세요.",
                             "Could not access Keychain. Check Keychain access for this app.")
        case .plan:
            return localized("이 계정에서 ChatGPT 플랜 사용을 승인해야 합니다. 플랜 및 워크스페이스 권한을 확인하세요.",
                             "Approve access to your ChatGPT plan. Check your plan and workspace permissions.")
        case .limit:
            return localized("사용 한도에 도달했거나 요청이 많습니다. 사용량을 확인한 뒤 다시 시도하세요.",
                             "Usage or request limit reached. Check your usage and try again later.")
        case .service:
            return localized("ChatGPT 요청을 완료하지 못했습니다. 연결과 모델을 확인하고 다시 시도하세요.",
                             "Could not complete the ChatGPT request. Check your connection and model, then try again.")
        case .invalid:
            return localized("완전한 톤을 받지 못했습니다. 요청을 조금 바꿔 다시 시도하세요.",
                             "Received an incomplete tone. Try rephrasing your request.")
        case .busy:
            return localized("이전 요청이 끝난 후 다시 시도하세요.",
                             "Wait for the previous request to finish.")
        case .cancelled:
            return localized("요청을 취소했습니다.",
                             "Request canceled.")
        }
    }
}

typealias ChatObject = [String:Any]

extension Data {
    var url64:String {
        base64EncodedString().replacingOccurrences(of:"+",with:"-").replacingOccurrences(of:"/",with:"_").replacingOccurrences(of:"=",with:"")
    }
    init?(url64 s:String) {
        let plain=s.replacingOccurrences(of:"-",with:"+").replacingOccurrences(of:"_",with:"/")
        self.init(base64Encoded:plain+String(repeating:"=",count:(4-plain.utf8.count%4)%4))
    }
}

struct LoginAttempt {
    static let issuer="https://auth.openai.com", resource="https://api.openai.com/v1"
    static let permission="chatgpt.tokens.use.direct"
    static let registration="dynamic_agent_client"
    let state=SymmetricKey(size:.bits256).withUnsafeBytes{Data($0).url64}
    let nonce=SymmetricKey(size:.bits256).withUnsafeBytes{Data($0).url64}
    let verifier=SymmetricKey(size:.bits256).withUnsafeBytes{Data($0).url64}

    static func form(_ values:[String:String]) -> String {
        let unreserved=CharacterSet(charactersIn:"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~")
        return values.map{key,value in key+"="+value.addingPercentEncoding(withAllowedCharacters:unreserved)!}.joined(separator:"&")
    }
    func authorize(_ callback:String, host:String, client:String?, hint:String?) -> URL {
        var fields=[
            "client_id":client ?? Self.registration, "ext_agent_host_id":host,
            "redirect_uri":callback, "resource":Self.resource, "response_type":"code",
            "scope":"openid profile email offline_access resource.invoke "+Self.permission,
            "state":state, "nonce":nonce, "code_challenge_method":"S256",
            "code_challenge":Data(SHA256.hash(data:Data(verifier.utf8))).url64
        ]
        if client == nil { fields["agent_name_hint"]="THR'd Party Remote" }
        else {fields["id_token_hint"]=hint}
        return URL(string:Self.issuer+"/api/accounts/authorize?"+Self.form(fields))!
    }

    struct Grant { let code,client,redirect:String }
    func callback(_ path:String, redirect:String, client:String?) throws -> Grant? {
        guard path.hasPrefix("/auth/callback?"), let items=URLComponents(string:path)?.queryItems,
              items.filter({$0.name=="state"}).count==1,
              items.first(where:{$0.name=="state"})?.value==state else {return nil}
        guard Set(items.map(\.name)).count==items.count else {throw DesignerError.auth}
        let values=Dictionary(uniqueKeysWithValues:items.map{($0.name,$0.value ?? "")})
        if values["error"] != nil {throw DesignerError.denied}
        guard values["iss"].map({$0==Self.issuer}) ?? true,
              let code=values["code"], !code.isEmpty, let issued=values["client_id"] ?? client,
              !issued.isEmpty, issued != Self.registration, client==nil || client==issued else {throw DesignerError.auth}
        return Grant(code:code,client:issued,redirect:redirect)
    }

    // Security expects a PKCS#1 public key. Encode the two unsigned JWK integers.
    static func rsaKey(_ jwk:ChatObject) throws -> SecKey {
        func der(_ tag:UInt8,_ bytes:Data) -> Data {
            let n=bytes.count
            if n<128 { return Data([tag,UInt8(n)])+bytes }
            if n<256 { return Data([tag,0x81,UInt8(n)])+bytes }
            return Data([tag,0x82,UInt8(n>>8),UInt8(n&255)])+bytes
        }
        func integer(_ key:String) throws -> Data {
            guard let s=jwk[key] as? String,let b=Data(url64:s),let first=b.first,b.count<=1024 else {throw DesignerError.auth}
            return der(2,first>=128 ? Data([0])+b : b)
        }
        let encoded=try der(0x30,integer("n")+integer("e"))
        let attrs=[kSecAttrKeyType:kSecAttrKeyTypeRSA,kSecAttrKeyClass:kSecAttrKeyClassPublic] as CFDictionary
        guard let key=SecKeyCreateWithData(encoded as CFData,attrs,nil), SecKeyGetBlockSize(key)>=256 else {throw DesignerError.auth}
        return key
    }

    func verify(_ token:String,client:String,jwks:[ChatObject]) throws -> (String,String) {
        let parts=token.components(separatedBy:".")
        func json(_ i:Int) throws -> ChatObject {
            guard let bytes=Data(url64:parts[i]),let obj=(try? JSONSerialization.jsonObject(with:bytes)) as? ChatObject else {throw DesignerError.auth}
            return obj
        }
        guard parts.count==3 else {throw DesignerError.auth}
        let header=try json(0)
        guard header["alg"] as? String=="RS256",let kid=header["kid"] as? String,
              let jwk=jwks.first(where:{$0["kid"] as? String==kid && $0["kty"] as? String=="RSA"}),
              let sig=Data(url64:parts[2]),
              SecKeyVerifySignature(try Self.rsaKey(jwk),.rsaSignatureMessagePKCS1v15SHA256,
                Data((parts[0]+"."+parts[1]).utf8) as CFData,sig as CFData,nil) else {throw DesignerError.auth}
        let claims=try json(1)
        let audience=claims["aud"] as? [String] ?? [claims["aud"] as? String ?? ""]
        guard claims["iss"] as? String==Self.issuer, audience.contains(client),
              (audience.count==1 && claims["azp"]==nil) || claims["azp"] as? String==client,
              claims["nonce"] as? String==nonce, let exp=claims["exp"] as? Double,exp>Date().timeIntervalSince1970,
              let subject=claims["sub"] as? String,!subject.isEmpty else {throw DesignerError.auth}
        return (subject,claims["email"] as? String ?? "ChatGPT")
    }
}

// One browser round trip. Bind only to IPv4 loopback, on an OS-assigned port.
@MainActor
final class BrowserLogin {
    private let listener:NWListener
    private var pending:CheckedContinuation<LoginAttempt.Grant,Error>?
    private var timeout:DispatchWorkItem?
    init() throws {
        let p=NWParameters.tcp
        p.requiredLocalEndpoint = .hostPort(host:"127.0.0.1",port:.any)
        listener=try NWListener(using:p)
    }
    private func finish(_ result:Result<LoginAttempt.Grant,Error>) {
        timeout?.cancel()
        listener.cancel()
        pending?.resume(with:result)
        pending=nil
    }
    func cancel(){finish(.failure(DesignerError.cancelled))}
    func start(_ attempt:LoginAttempt,host:String,client:String?,hint:String?,
               open:@escaping (URL)->Bool={NSWorkspace.shared.open($0)}) async throws -> LoginAttempt.Grant {
        try await withCheckedThrowingContinuation { continuation in
            pending=continuation
            let deadline=DispatchWorkItem { [weak self] in self?.finish(.failure(DesignerError.timeout)) }
            timeout=deadline
            DispatchQueue.main.asyncAfter(deadline:.now()+180,execute:deadline)
            listener.stateUpdateHandler={ [weak self] state in
                MainActor.assumeIsolated {
                    guard let self,self.pending != nil else {return}
                    switch state {
                    case .ready:
                        guard let port=self.listener.port,
                              open(attempt.authorize("http://127.0.0.1:\(port)/auth/callback",host:host,client:client,hint:hint))
                        else {self.finish(.failure(DesignerError.callback));return}
                    case .failed,.waiting: self.finish(.failure(DesignerError.callback))
                    default: break
                    }
                }
            }
            listener.newConnectionHandler={ [weak self] connection in
                MainActor.assumeIsolated {
                    connection.start(queue:.main)
                    DispatchQueue.main.asyncAfter(deadline:.now()+8){connection.cancel()}
                    self?.receive(connection,Data(),attempt,client)
                }
            }
            listener.start(queue:.main)
        }
    }
    private func receive(_ c:NWConnection,_ prefix:Data,_ attempt:LoginAttempt,_ client:String?) {
        c.receive(minimumIncompleteLength:1,maximumLength:8192){[weak self] data,_,done,error in
            MainActor.assumeIsolated {
                guard let self,self.pending != nil,let port=self.listener.port,let data,error==nil else {c.cancel();return}
                let bytes=prefix+data
                guard bytes.count<=16384 else {c.cancel();return}
                let request=String(decoding:bytes,as:UTF8.self)
                if !request.contains("\r\n\r\n") {
                    if !done {self.receive(c,bytes,attempt,client)} else {c.cancel()}
                    return
                }
                let lines=request.components(separatedBy:"\r\n")
                let parts=lines[0].components(separatedBy:" ")
                guard parts.count==3,parts[0]=="GET",lines.contains(where:{$0.lowercased()=="host: 127.0.0.1:\(port)"}) else {c.cancel();return}
                let result:Result<LoginAttempt.Grant,Error>
                do {
                    guard let grant=try attempt.callback(parts[1],redirect:"http://127.0.0.1:\(port)/auth/callback",client:client) else {c.cancel();return}
                    result = .success(grant)
                } catch {result = .failure(error)}
                let reply="HTTP/1.1 200 OK\r\nContent-Type: text/plain; charset=utf-8\r\nConnection: close\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\n\r\n" +
                    localized("THR'd Party Remote로 돌아가 로그인 결과를 확인하세요. 이 창은 닫아도 됩니다.","Return to THR'd Party Remote to check your sign-in. You can close this window.")
                c.send(content:Data(reply.utf8),completion:.contentProcessed{_ in c.cancel()})
                self.finish(result)
            }
        }
    }
}
