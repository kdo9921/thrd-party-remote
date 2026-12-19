const fs=require('fs'),assert=require('node:assert/strict'),{chromium}=require('playwright')
const dir='/Applications/THR Remote.app/Contents/Resources/'
const factory=fs.readdirSync(dir).filter(f=>f.endsWith('.thrl6p')).map(f=>fs.readFileSync(dir+f,'utf8'))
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
 case 'init':return {factory,local:'[]'}
 case 'dirty':return true;case 'status':return !window.disconnected
 case 'export':window.exported=arg.data;return true
 case 'open':return window.exported
 case 'save':window.saved=arg.data;return true
 case 'read':return fields(tone)
 case 'adjust':window.adjusted=arg.target;return arg.target
 default:throw Error(arg.action)
 }
 }}}}},factory)
 await page.goto('file://'+process.cwd()+'/web/index.html')
 const click=a=>page.click('[data-act="'+a+'"]')
 const shot=async name=>{await page.mouse.move(0,0);await page.waitForTimeout(250);await page.screenshot({path:'build/'+name+'.png'})}
 await page.waitForSelector('.dial')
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
 await click('live');await click('continue')
 assert.ok(await page.evaluate(()=>live))
 await click('toggle4')
 assert.deepEqual(await page.evaluate(()=>adjusted),await page.evaluate(()=>fields(tone)))
 await page.evaluate(async()=>{window.disconnected=true;await poll()})
 assert.equal(await page.evaluate(()=>live),false)
 assert.equal(await page.evaluate(()=>factory.length),factory.length)
 assert.ok(await page.evaluate(()=>factory.every(p=>json(fields(fromDevice(fields(p))))===json(fields(p)))))
 await page.setViewportSize({width:960,height:618});await click('page2');await shot('Small')
 await click('page6');await shot('SmallFX')
 await click('page3');await shot('SmallCab')
 assert.equal(errors.length,0)
 console.log('PASS',factory.length,'factory presets, drag, undo/redo, A/B, models, bypass, save, import/export, mock LIVE and disconnect')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
