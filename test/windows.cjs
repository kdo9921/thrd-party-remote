// Run the shared Playwright suites through the shipped WebView2 message adapter.
// Only the native transport and the virtual host are simulated here.
const fs=require('node:fs'),path=require('node:path')
const origin='https://studio.invalid'
module.exports=async page=>{
 const root=path.resolve('web')
 await page.route('**/*',route=>{
  const url=new URL(route.request().url()),file=path.resolve(root,'.'+url.pathname)
  if(url.origin!==origin||path.dirname(file)!==root)return route.abort()
  return route.fulfill({path:file})
 })
 await page.addInitScript({content:`
 window.chrome ??= {};
 window.chrome.webview={
  addEventListener(type,fn){this.receive=fn},
  async postMessage({id,request}){
   try{
    const result=await window.webkit.messageHandlers.studio.postMessage(structuredClone(request))
    this.receive({data:{id,result:structuredClone(result)}})
   }catch(e){this.receive({data:{id,error:e.message}})}
  }
 };
 ${fs.readFileSync('windows/App/bridge.js','utf8')}
 `})
 return origin+'/index.html'
}
