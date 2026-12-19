const fs=require('fs'),assert=require('node:assert/strict'),{chromium}=require('playwright')
const dir='/Applications/THR Remote.app/Contents/Resources/'
const factory=fs.existsSync(dir)?fs.readdirSync(dir).filter(f=>f.endsWith('.thrl6p')).map(f=>fs.readFileSync(dir+f,'utf8')):[]
;(async()=>{
 const browser=await chromium.launch()
 try{
 const page=await browser.newPage({viewport:{width:1350,height:834}})
 page.setDefaultTimeout(2500)
 const errors=[]
 page.on('pageerror',e=>{console.log(e);errors.push(e)})
 page.on('console',m=>console.log(m.text()))
 await page.addInitScript(factory=>{
 window.webkit={messageHandlers:{studio:{postMessage:async arg=>{
 switch(arg.action){
 case 'init':return {factory:location.hash==='#no-yamaha'?[]:factory,local:'[]',autoRead:true}
 case 'dirty':return true;case 'status':return window.disconnected?'offline':window.linked?'ready':'detected'
 case 'export':window.exported=arg.data;return true
 case 'open':return window.exported
 case 'save':window.saved=arg.data;return true
 case 'read':
  window.reads=(window.reads||0)+1
  if(window.failRead)throw Error('USB timeout')
  window.linked=true
  return {...fields(tone),name:tone.data.meta.name}
 case 'adjust':{
  window.adjustCount=(window.adjustCount||0)+1
  if(window.failAdjust)throw Error('test mismatch')
  window.adjusted=arg.target
  const key='GuitarProc.SpkSimType'
  if(Object.hasOwn(arg.target,key))return arg.target
  if('GuitarProc.Thresh' in arg.target||'GuitarProc.Decay' in arg.target)throw Error('Gate defaults overridden')
  const classic=arg.target.Amp==='THR10_Lead'
  return {...arg.target,[key]:classic?0:arg.target.Amp==='THR30_Blondie'?3:arg.target.Amp==='THR10C_Deluxe'?13:7,
    'GuitarProc.Thresh':classic?-38:-33,'GuitarProc.Decay':classic?0.6:0.205}
 }
 default:throw Error(arg.action)
 }
 }}}}},factory)
 await page.goto('file://'+process.cwd()+'/web/index.html')
 const click=a=>page.click('[data-act="'+a+'"]')
 const shot=async name=>{await page.mouse.move(0,0);await page.waitForTimeout(250);await page.screenshot({path:'build/'+name+'.png'})}
 await page.waitForSelector('.dial')
 await page.waitForSelector('.device .found')
 assert.equal(await page.evaluate(()=>window.reads===1&&!live&&!window.adjusted),true)
 await page.evaluate(()=>{document.querySelector('#notice').className=''})
 await shot('Preview')
 await click('amps');await shot('Models');await click('model0');await shot('Clean')
 await click('page5');await shot('Echo')
 await click('page3');await shot('Cab')
 await click('cab16');await click('page2')
 await click('bank2');await click('right');await click('right');await click('right')
 await shot('Modern')
 const val=()=>page.evaluate(()=>group(2).Drive)
 const gain=await val()
 const box=await page.locator('[data-key=Drive]').boundingBox()
 await page.mouse.move(box.x+28,box.y+28);await page.mouse.down();await page.mouse.move(box.x+28,box.y+110);await page.mouse.up()
 const newGain=await val()
 assert.ok(newGain<gain)
 await click('undo');assert.equal(await val(),gain)
 await click('redo');assert.equal(await val(),newGain)
 await click('B');assert.equal(await val(),gain)
 await click('A');assert.equal(await val(),newGain)
 await click('copy');await click('B');assert.equal(await val(),newGain)
 await click('page4');await click('fx1');await click('toggle4')
 await click('save');await page.fill('input','앰프 테스트');await click('store')
 await click('export')
 assert.equal(await page.evaluate(()=>JSON.parse(saved)[0].data.meta.name),'앰프 테스트')
 await click('presets');await click('open');await click('continue')
 await click('live')
 assert.ok(await page.evaluate(()=>live&&!modal.open))
 const switchPreset=async action=>{
   const count=await page.evaluate(()=>window.adjustCount)
   if(!['next','prev'].includes(action))await click('presets')
   await click(action)
   assert.ok(await page.evaluate(()=>live&&ready&&!modal.open&&!document.querySelector('#notice').classList.contains('show')))
   assert.equal(await page.evaluate(()=>window.adjustCount),count+1)
   assert.deepEqual(await page.evaluate(()=>adjusted),await page.evaluate(()=>fields(tone)))
 }
 for(const action of ['next','prev',...(factory.length?['factory0']:[]),'local0','open'])await switchPreset(action)
 await click('live')
 const beforeOff=await page.evaluate(()=>window.adjustCount)
 await click('next')
 assert.ok(await page.evaluate(()=>!live&&!modal.open))
 assert.equal(await page.evaluate(()=>window.adjustCount),beforeOff)
 await click('presets');await click('open')
 await click('live')
 await click('page2')
 const initialCab=await page.evaluate(()=>cab())
 for(const action of ['right','bank0','bank1','bank2','model0']){
   if(action==='model0')await click('amps')
   await click(action)
   assert.ok(await page.evaluate(()=>live&&ready&&document.querySelector('[data-act=live]').classList.contains('active')))
   assert.ok(await page.evaluate(()=>!Object.hasOwn(adjusted,'GuitarProc.SpkSimType')))
   assert.equal(await page.evaluate(()=>adjusted.Amp),await page.evaluate(()=>amp().id))
   const expected=await page.evaluate(()=>amp().id==='THR10C_Deluxe'?13:7)
   assert.equal(await page.evaluate(()=>cab()),expected)
   if(action==='right'){
     await click('undo')
     assert.equal(await page.evaluate(()=>adjusted['GuitarProc.SpkSimType']),initialCab)
     await click('redo')
     assert.equal(await page.evaluate(()=>cab()),expected)
   }
 }
 assert.match(await page.locator('[data-act=page3]').innerText(),/American 1×12/)
 await click('amps');await click('model2')
 assert.ok(await page.evaluate(()=>live&&amp().id==='THR10_Lead'&&cab()===0&&group(0).Thresh===-38&&group(0).Decay===0.6))
 await click('bank1')
 assert.ok(await page.evaluate(()=>live&&amp().id==='THR30_Blondie'&&cab()===3&&group(0).Thresh===-33&&group(0).Decay===0.205))
 await click('export')
 assert.equal(await page.evaluate(()=>JSON.parse(exported).data.tone.THRGroupGate.Thresh),-33)
 assert.equal(await page.evaluate(()=>JSON.parse(exported).data.tone.THRGroupCab.SpkSimType),3)
 await click('toggle4')
 assert.equal(await page.evaluate(()=>adjusted['GuitarProc.SpkSimType']),3)
 await click('page3');await click('cab0')
 assert.ok(await page.evaluate(()=>live&&cab()===0&&adjusted['GuitarProc.SpkSimType']===0))
 assert.deepEqual(await page.evaluate(()=>adjusted),await page.evaluate(()=>fields(tone)))
 const countBeforeCancel=await page.evaluate(()=>window.adjustCount)
 await click('next');await click('close')
 assert.ok(await page.evaluate(()=>live))
 assert.equal(await page.evaluate(()=>window.adjustCount),countBeforeCancel)
 await click('next');await click('continue')
 assert.ok(await page.evaluate(()=>live&&ready&&!modal.open))
 assert.equal(await page.evaluate(()=>window.adjustCount),countBeforeCancel+1)
 await click('toggle4')
 await page.evaluate(async()=>{window.disconnected=true;await poll()})
 assert.equal(await page.evaluate(()=>live),false)
 assert.equal(await page.evaluate(()=>factory.length),factory.length)
 assert.ok(await page.evaluate(()=>factory.every(p=>json(fields(fromDevice(fields(p))))===json(fields(p)))))
 await page.setViewportSize({width:960,height:618});await click('page2');await shot('Small')
 await click('page6');await shot('SmallFX')
 await click('page3');await shot('SmallCab')
 // A reconnect must not discard local edits or enable LIVE.
 assert.ok(await page.evaluate(async()=>{
    const old=JSON.stringify(tone),n=window.reads
    window.linked=window.disconnected=false;await poll()
    return !ready&&!live&&window.reads===n&&JSON.stringify(tone)===old
 }))
 assert.ok(await page.evaluate(async()=>{
    loadPreset(factory[0]||starter())
    window.disconnected=true;await poll()
    window.disconnected=false;window.failRead=true;await poll()
    return !ready&&port&&!live
 }))
 await page.evaluate(()=>{window.failRead=false})
 await click('usb');await click('read')
 assert.ok(await page.evaluate(()=>ready&&!live))
 assert.ok(await page.evaluate(async()=>{
   window.disconnected=true;window.linked=false;await poll()
   const n=window.reads
   window.disconnected=false;await poll()
   return ready&&!live&&window.reads===n+1
 }))
 // Startup with no Yamaha resources must still connect directly.
 await page.goto('about:blank')
 await page.goto('file://'+process.cwd()+'/web/index.html#no-yamaha')
 await page.waitForSelector('.device .found')
 assert.ok(await page.evaluate(()=>!factory.length&&ready&&readback&&!live&&window.reads===1&&!window.adjusted))
 await click('live')
 await page.evaluate(()=>{window.failAdjust=true})
 await click('right')
 assert.ok(await page.evaluate(()=>!live&&!ready))
 assert.equal(errors.length,0)
 console.log('PASS',factory.length,'factory presets, drag, undo/redo, A/B, models, bypass, save, import/export, mock LIVE preset switching, Lead gate defaults, transmission error, reconnect, startup without Yamaha resources')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
