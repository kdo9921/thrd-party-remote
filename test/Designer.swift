import Cocoa
import Security
import CryptoKit

// No live ChatGPT account, persistent credentials, or amp required.
@main struct DesignerTests {
    @MainActor static func main() async throws {
        let models=ToneModels(["models":[
            ["visibility":"hide","slug":"hidden"],
            ["visibility":"list","slug":"first","display_name":"First choice","extra":"private"],
            ["visibility":"list","slug":"second"],
            ["visibility":"list","slug":"first"],
            ["visibility":"list","slug":" "],
            ["visibility":"list"]
        ]])
        precondition(models.choices==[["name":"First choice","slug":"first"],["name":"second","slug":"second"]])
        precondition(models.resolve("")=="first" && models.resolve("second")=="second")
        precondition(models.resolve("hidden")==nil && models.resolve("removed")==nil)
        precondition(ToneModels([:]).resolve("")==nil)
        print("PASS account model order, automatic and manual selection, unavailable models")
        func messages(_ input:String) throws -> [[String:String]] {
            let catalog=#"{"cabinet":{"British 4×12":"Marshall 1960A"}}"#
            let data=try TonePrompt.body(model:"first",catalog:catalog,input:input)
            let body=try JSONSerialization.jsonObject(with:data) as! ChatObject
            precondition(body["model"] as? String=="first" && body["instructions"]==nil)
            precondition(body["store"] as? Bool==false && body["stream"] as? Bool==true)
            let rows=body["input"] as! [[String:String]]
            precondition(rows.map{$0["role"]}==["developer","user"])
            precondition(rows[0]["content"]!.hasSuffix(catalog) && rows[1]["content"]==input)
            return rows
        }
        let first=try messages(#"{"responseLanguage":"Korean","request":"클린"}"#)
        let second=try messages(#"{"responseLanguage":"English","request":"Lead"}"#)
        precondition(first[0]==second[0] && first[1] != second[1])
        print("PASS stable developer prefix and separate user input")
        let attempt=LoginAttempt()
        let address="http://127.0.0.1:3000/auth/callback"
        let ignored=try attempt.callback("/auth/callback?code=bad&state=other",redirect:address,client:"one")
        precondition(ignored==nil)
        for params in ["code=x","error=access_denied","client_id=one&code=a&code=b","code=a&client_id=dynamic_agent_client"] {
            do {
                _=try attempt.callback("/auth/callback?state=\(attempt.state)&"+params,redirect:address,client:nil)
                fatalError("invalid grant")
            }catch is DesignerError {}
        }
        let browser=try BrowserLogin()
        let result=try await browser.start(attempt,host:"test",client:nil,hint:nil){url in
            let items=URLComponents(url:url,resolvingAgainstBaseURL:false)!.queryItems!
            let fields=Dictionary(uniqueKeysWithValues:items.map{($0.name,$0.value!)})
            precondition(fields["client_id"]==LoginAttempt.registration && fields["state"]==attempt.state)
            precondition(fields["code_challenge"]==Data(SHA256.hash(data:Data(attempt.verifier.utf8))).url64)
            let redirect=fields["redirect_uri"]!
            precondition(redirect.hasPrefix("http://127.0.0.1:"))
            let callback=URL(string:redirect+"?state=\(attempt.state)&code=test&client_id=example")!
            URLSession.shared.dataTask(with:callback){_,_,_ in }.resume()
            return true
        }
        precondition(result.code=="test" && result.client=="example")
        // Create a temporary signing identity to exercise the normal OIDC checks.
        let attrs=[kSecAttrKeyType as String:kSecAttrKeyTypeRSA,kSecAttrKeySizeInBits as String:2048] as [String:Any]
        let key=SecKeyCreateRandomKey(attrs as CFDictionary,nil)!
        let pub=SecKeyCopyExternalRepresentation(SecKeyCopyPublicKey(key)!,nil)! as Data
        let jwks=[["kty":"RSA","kid":"test","n":pub.dropLast(5).suffix(256).url64,"e":"AQAB"]]
        func sign(_ nonce:String) throws -> String {
            let header=Data(#"{"alg":"RS256","kid":"test"}"#.utf8).url64
            let claims:ChatObject=["iss":LoginAttempt.issuer,"sub":"user","aud":"example","nonce":nonce,"exp":Date().timeIntervalSince1970+300]
            let payload=try JSONSerialization.data(withJSONObject:claims).url64
            let message=header+"."+payload
            let signature=SecKeyCreateSignature(key,.rsaSignatureMessagePKCS1v15SHA256,Data(message.utf8) as CFData,nil)! as Data
            return message+"."+signature.url64
        }
        let token=try sign(attempt.nonce)
        let identity=try attempt.verify(token,client:"example",jwks:jwks)
        precondition(identity.0=="user")
        for (value,client) in [(token,"other"),(try sign("other"),"example"),(token+"X","example")] {
            do {_=try attempt.verify(value,client:client,jwks:jwks);fatalError("invalid identity")}catch is DesignerError {}
        }
        var stream=ToneStream()
        let incomplete=try stream.receive(#"data: {"type":"response.output_text.delta","delta":"test"}"#)
        let complete=try stream.receive(#"data: {"type":"response.completed"}"#)
        precondition(incomplete==nil && complete=="test")
        do {_=try stream.receive(#"data: {"type":"response.failed"}"#);fatalError("partial stream")}catch is DesignerError {}
        print("PASS ChatGPT loopback, PKCE, ID token validation, SSE completion and failures")
    }
}
