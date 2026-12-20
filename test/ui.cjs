const windows=process.env.THR_TEST_WINDOWS==='1'
const fs=require('fs'),assert=require('node:assert/strict'),{chromium}=require('playwright')
const dir='/Applications/THR Remote.app/Contents/Resources/'
const factory=fs.existsSync(dir)?fs.readdirSync(dir).filter(f=>f.endsWith('.thrl6p')).map(f=>fs.readFileSync(dir+f,'utf8')):[]
const locale=process.env.THR_TEST_LOCALE||'ko-KR'
const korean=locale==='ko-KR'
;(async()=>{
 const browser=await chromium.launch()
 try{
 const page=await browser.newPage({locale,viewport:{width:1350,height:834}})
 page.setDefaultTimeout(2500)
 const errors=[]
 page.on('pageerror',e=>{console.log(e);errors.push(e)})
 page.on('console',m=>console.log(m.text()))
 await page.addInitScript(factory=>{
 window.levels={GuitarVolume:.35,AudioVolume:.4}
 window.outputWrites=[]
 window.webkit={messageHandlers:{studio:{postMessage:async arg=>{
 switch(arg.action){
 case 'init':return {customLabels:sessionStorage.customLabels,customLogos:JSON.parse(sessionStorage.logos||'{}'),factory:location.hash==='#no-yamaha'?[]:factory,local:sessionStorage.library||'[]',favorites:JSON.parse(sessionStorage.favorites||'[]')}
 case 'favorites':sessionStorage.favorites=JSON.stringify(arg.keys);return true
 case 'outputs':return {...window.levels}
 case 'setOutput':{
  window.outputWrites.push(arg)
  if(window.pauseOutput)await new Promise(r=>window.finishOutput=r)
  if(arg.expected!==window.levels[arg.channel])throw Error('physical control moved')
  return window.levels[arg.channel]=arg.ticks/100
 }
 case 'dirty':return true;case 'status':return window.disconnected?'offline':window.linked?'ready':'detected'
 case 'export':window.exported=arg.data;return true
 case 'open':return window.exported
 case 'save':
  if(window.failSave)throw Error('Library write failed')
  sessionStorage.library=window.saved=arg.data
  if(arg.removeFavorite){
   const keys=JSON.parse(sessionStorage.favorites||'[]')
   sessionStorage.favorites=JSON.stringify(keys.filter(key=>key!==arg.removeFavorite))
  }
  return true
 case 'memories':
  return window.memories??=Array.from({length:5},(_,i)=>({...fields(decodePreset(fallbackRows[i])),name:'Memory '+(i+1)}))
 case 'assign':
  if(!arg.confirmed||arg.backup!==json(fromDevice(window.memories[arg.slot])))throw Error('missing backup')
  window.writes=(window.writes||0)+1
  if(window.failWrite)throw Error('memory mismatch')
  window.memories[arg.slot]={...arg.target,name:arg.name}
  return true
 case 'recall':
  return window.deviceTone=window.memories[arg.slot]
 case 'read':
  window.reads=(window.reads||0)+1
  if(window.failRead)throw Error('USB timeout')
  window.linked=true
  return window.deviceTone||{...fields(tone),name:tone.data.meta.name}
 case 'adjust':{
  window.adjustCount=(window.adjustCount||0)+1
  if(window.holdAdjust)await new Promise(resolve=>{window.releaseAdjust=resolve})
  if(window.failAdjust)throw Error('test mismatch')
  window.adjusted=arg.target
  const key='GuitarProc.SpkSimType'
  if(Object.hasOwn(arg.target,key))return arg.target
  if('GuitarProc.GateEnable' in arg.target||'GuitarProc.Thresh' in arg.target||'GuitarProc.Decay' in arg.target)throw Error('Gate defaults overridden')
  const classic=arg.target.Amp==='THR10_Lead',modern=arg.target.Amp==='THR10_Brit'
  return {...arg.target,[key]:classic||modern?0:arg.target.Amp==='THR30_Blondie'?3:arg.target.Amp==='THR10C_Deluxe'?13:7,
    'GuitarProc.GateEnable':modern?1:0,'GuitarProc.Thresh':classic?-38:modern?-16:-33,'GuitarProc.Decay':classic?0.6:0.205}
 }
 default:throw Error(arg.action)
 }
 }}}}},factory)
 const url=windows?await require('./windows.cjs')(page):require('node:url').pathToFileURL(process.cwd()+'/web/index.html').href
 await page.goto(url)
 if(windows)assert.ok(await page.evaluate(()=>window.thrWindows&&ui.saveNote.includes('PC')))
 const click=a=>page.click('[data-act="'+a+'"]')
 const shot=async name=>{await page.mouse.move(0,0);await page.waitForTimeout(250);await page.screenshot({path:'build/'+name+'.png'})}
 await page.waitForSelector('.dial')
 await page.waitForSelector('.device .found')
 assert.equal(await page.evaluate(()=>window.reads===1&&ready&&!window.adjusted),true)
 // Output volume is independent of patch history and cannot queue across reconnects.
 const guitar=page.locator('[data-channel=GuitarVolume]'),audio=page.locator('[data-channel=AudioVolume]')
 const originalPatch=await page.evaluate(()=>json(tone))
 assert.equal(await guitar.getAttribute('aria-valuetext'),'3.5')
 assert.equal(await audio.getAttribute('aria-valuetext'),'4.0')
 await guitar.press('ArrowUp')
 assert.deepEqual(await page.evaluate(()=>window.levels),{GuitarVolume:.36,AudioVolume:.4})
 const audioBounds=await audio.boundingBox()
 await page.mouse.move(audioBounds.x+18,audioBounds.y+20)
 await page.mouse.down()
 await page.mouse.move(audioBounds.x+18,audioBounds.y+35)
 await page.mouse.up()
 assert.deepEqual(await page.evaluate(()=>window.levels),{GuitarVolume:.36,AudioVolume:.35})
 assert.ok(await page.evaluate(p=>json(tone)===p&&!dirty()&&!undo.length&&!window.adjusted,originalPatch))
 await page.evaluate(()=>{window.levels.GuitarVolume=.28;return outputs.refresh()})
 assert.equal(await guitar.getAttribute('aria-valuetext'),'2.8')
 await page.evaluate(()=>{window.pauseOutput=true})
 await guitar.press('ArrowRight');await guitar.press('ArrowRight');await guitar.press('ArrowRight')
 await page.evaluate(()=>{window.pauseOutput=false;window.finishOutput()})
 await page.waitForFunction(()=>window.levels.GuitarVolume===.31)
 assert.deepEqual(await page.evaluate(()=>window.outputWrites.map(o=>o.ticks)),[36,35,29,31])
 await page.evaluate(()=>{window.levels.AudioVolume=.2})
 await audio.press('ArrowUp')
 await page.waitForFunction(()=>document.querySelector('[data-channel=AudioVolume] b').textContent==='2.0')
 assert.ok(await page.evaluate(()=>ready&&window.levels.AudioVolume===.2&&!window.adjusted))
 console.log('PASS output drag, keys, coalescing, physical changes and stale edit rejection')
 await page.evaluate(()=>{document.querySelector('#notice').className=''})
 assert.deepEqual(await page.evaluate(()=>[
  ...[0,.29,.5799,Math.fround(.7),.99999,1].map(v=>display('Drive',v)),
  display('Thresh',-38.91),display('Thresh',Math.fround(-38.2))
 ]),['0.0','2.9','5.7','7.0','9.9','10.0','-39.0 dB','-38.2 dB'])
 assert.ok(await page.evaluate(()=>all('.dial output').every(o=>/^\d+\.\d$/.test(o.textContent))))
 await page.evaluate(async()=>{
  const material=new Image()
  material.src='walnut.png'
  await material.decode()
 })
 await shot('Preview')
 await click('amps')
 assert.ok(await page.evaluate(()=>{
  const choices=all('.models button')
  return choices.length===24&&choices.every((b,i)=>{
   const {id,bank,channel,ref}=amps[i],sound=ui.ampSounds[id]
   return sound?.trim()&&sound!==ref&&b.querySelector('span').firstChild.textContent===channel&&
    b.querySelector('small').textContent===sound&&b.scrollWidth<=b.clientWidth&&b.scrollHeight<=b.clientHeight&&
    b.getAttribute('aria-label')===bank+' '+channel+' · '+sound&&b.dataset.act==='model'+i
  })&&
   all('.models .active').length===1&&$('.models .active').dataset.act==='model'+amp().index&&
   !!$('.models .active svg')
 }))
 assert.match(await page.locator('[data-act="model17"] small').innerText(),korean?/서스테인/:/sustain/)
 assert.match(await page.locator('.amp-picker .amp-source').innerText(),korean?/야마하 THR-II/:/Yamaha’s THR-II/)
 await shot('Models');await click('model0');await shot('Clean')
 await click('page5');await shot('Echo')
 const ampSnapshot=await page.evaluate(()=>({tone:json(tone),writes:window.adjustCount}))
 await click('page3');await shot('Cab')
 await click('ampHead')
 assert.ok(await page.evaluate(before=>screen===2&&json(tone)===before.tone&&window.adjustCount===before.writes,ampSnapshot))
 await click('page3')
 // Hold one write open and click through the same coordinates as a user.
 const hold=()=>page.evaluate(()=>{window.holdAdjust=true})
 const finish=async()=>{
   await page.evaluate(()=>{window.holdAdjust=false;window.releaseAdjust()})
   await page.waitForFunction(()=>!working)
   assert.ok(await page.evaluate(()=>!document.querySelector('.busy,#applying.show,[inert]')))
 }
 const count=await page.evaluate(()=>window.adjustCount)
 const otherCab=await page.locator('[data-act=cab3]').boundingBox()
 await hold()
 await page.evaluate(()=>{
   document.querySelector('[data-act=cab2]').click()
   if(!working||document.querySelector('#applying.show'))throw Error('Unexpected initial busy state')
 })
 await page.mouse.click(otherCab.x+12,otherCab.y+12)
 assert.ok(await page.isVisible('#applying.show span'))
 await page.mouse.click(otherCab.x+12,otherCab.y+12)
 await page.keyboard.press(windows?'Control+z':'Meta+z')
 assert.equal(await page.locator('#applying').evaluate(el=>getComputedStyle(el).backgroundColor),'rgba(0, 0, 0, 0)')
 await shot('Applying')
 await finish()
 assert.ok(await page.evaluate(n=>ready&&cab()===2&&window.adjustCount===n+1,count))
 const beforeCab=await page.evaluate(()=>fields(tone))
 for(let i=0;i<=16;i++){
   await click('cab'+i)
   assert.ok(await page.evaluate(i=>ready&&cab()===i&&readback['GuitarProc.SpkSimType']===i,i))
   assert.deepEqual(await page.evaluate(()=>adjusted),{...beforeCab,'GuitarProc.SpkSimType':i})
   assert.equal(await page.locator('.cabview .active').getAttribute('data-act'),'cab'+i)
   if(i===11){
     assert.deepEqual(await page.evaluate(()=>['.cabview .active','.chooser [data-act=cabs]','[data-act=page3] small','.cab11 .cloth span'].map(s=>$(s).textContent)),
       ['Yamaha 2×12','Yamaha 2×12','Yamaha 2×12','Yamaha'])
   }
 }
 for(const [action,index] of [['right',0],['left',16],['undo',0],['redo',16]]){
   await click(action)
   assert.ok(await page.evaluate(i=>ready&&cab()===i&&readback['GuitarProc.SpkSimType']===i,index))
 }
 await click('cabs')
 await page.click('dialog [data-act=cab1]')
 assert.ok(await page.evaluate(()=>ready&&!modal.open&&cab()===1&&readback['GuitarProc.SpkSimType']===1))
 await click('cab16');await click('page2')
 await click('bank2');await click('right');await click('right');await click('right')
 await shot('Modern')
 const val=()=>page.evaluate(()=>group(2).Drive)
 const gain=await val()
 const box=await page.locator('[data-key=Drive]').boundingBox()
 await page.mouse.move(box.x+28,box.y+28);await page.mouse.down();await page.mouse.move(box.x+28,box.y+110);await page.mouse.up()
 const newGain=await val()
 assert.ok(newGain<gain)
 assert.equal(newGain,Math.max(0,Math.floor(gain*100+1e-6)-41)/100)
 const drive=page.locator('[data-key=Drive]')
 assert.equal(await drive.locator('output').textContent(),(Math.floor(newGain*100+1e-10)/10).toFixed(1))
 assert.equal(await drive.getAttribute('aria-valuetext'),await drive.locator('output').textContent())
 assert.equal(await page.evaluate(()=>adjusted['Amp.Drive']),newGain)
 await click('undo');assert.equal(await val(),gain)
 await click('redo');assert.equal(await val(),newGain)
 await click('B');assert.equal(await val(),gain)
 await click('A');assert.equal(await val(),newGain)
 await click('copy');await click('B');assert.equal(await val(),newGain)
 await click('page4');await click('fx1');await click('toggle4')
 await click('save');await page.fill('input','앰프 테스트');await click('store')
 await click('export')
 assert.equal(await page.evaluate(()=>JSON.parse(saved)[0].data.meta.name),'앰프 테스트')
 await click('presets')
 await page.click('[data-act=local0]+.star')
 assert.ok(await page.evaluate(()=>favorites.has('local:앰프 테스트')&&modal.open))
 await page.click('[data-act=local0]+.star')
 await click('open')
 assert.ok(await page.evaluate(()=>ready&&!modal.open&&!document.querySelector('[data-act=live]')))
 const switchPreset=async action=>{
   const count=await page.evaluate(()=>window.adjustCount)
   if(!['next','prev'].includes(action))await click('presets')
   const tab=['factory0','artist0','sheet0','local0'].indexOf(action)
   if(tab>=0)await click('tab'+tab)
   await click(action)
   assert.ok(await page.evaluate(()=>ready&&!modal.open&&!document.querySelector('#notice').classList.contains('show')))
   assert.equal(await page.evaluate(()=>window.adjustCount),count+1)
   assert.deepEqual(await page.evaluate(()=>adjusted),await page.evaluate(()=>fields(tone)))
 }
 for(const action of ['next','prev','factory0','artist0','sheet0','local0','open'])await switchPreset(action)
 await click('presets');await click('open')
 await click('page2')
 const initialCab=await page.evaluate(()=>cab())
 for(const action of ['right','bank0','bank1','bank2','model0']){
   if(action==='model0')await click('amps')
   await click(action)
   assert.ok(await page.evaluate(()=>ready&&!!document.querySelector('.device .found')))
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
 assert.ok(await page.evaluate(()=>ready&&amp().id==='THR10_Lead'&&cab()===0&&group(0).Thresh===-38&&group(0).Decay===0.6))
 await click('bank1')
 assert.ok(await page.evaluate(()=>ready&&amp().id==='THR30_Blondie'&&cab()===3&&group(0).Thresh===-33&&group(0).Decay===0.205))
 for(const bank of [2,0,2,1]){
   await click('bank'+bank)
   assert.ok(await page.evaluate(()=>ready&&!!document.querySelector('.device .found')))
   assert.equal(await page.evaluate(()=>enabled(0)),bank===2)
   assert.equal(await page.evaluate(()=>document.querySelector('footer .block').classList.contains('lit')),bank===2)
   assert.equal(await page.evaluate(()=>group(0).Thresh),[-38,-33,-16][bank])
   await click('toggle4')
   assert.equal(await page.evaluate(()=>adjusted['GuitarProc.GateEnable']),Number(bank===2))
 }
 await click('export')
 assert.equal(await page.evaluate(()=>JSON.parse(exported).data.tone.THRGroupGate.Thresh),-33)
 assert.equal(await page.evaluate(()=>JSON.parse(exported).data.tone.THRGroupCab.SpkSimType),3)
 await click('toggle4')
 assert.equal(await page.evaluate(()=>adjusted['GuitarProc.SpkSimType']),3)
 await click('page3');await click('cab0')
 assert.ok(await page.evaluate(()=>ready&&cab()===0&&adjusted['GuitarProc.SpkSimType']===0))
 assert.deepEqual(await page.evaluate(()=>adjusted),await page.evaluate(()=>fields(tone)))
 const countBeforeSwitch=await page.evaluate(()=>window.adjustCount)
 assert.ok(await page.evaluate(()=>pending()))
 await click('next')
 assert.ok(await page.evaluate(()=>ready&&!modal.open&&!pending()))
 assert.equal(await page.evaluate(()=>window.adjustCount),countBeforeSwitch+1)
 await click('toggle4')
 await page.evaluate(async()=>{window.disconnected=true;await poll()})
 assert.equal(await page.evaluate(()=>ready),false)
 assert.equal(await page.evaluate(()=>factory.length),Math.max(41,factory.length))
 assert.ok(await page.evaluate(()=>factory.every(p=>json(fields(fromDevice(fields(p))))===json(fields(p)))))
 await page.setViewportSize({width:960,height:618});await click('page2');await shot('Small')
 await click('page6');await shot('SmallFX')
 await click('page3');await shot('SmallCab')
 // Do not replay stale edits. Recover from hardware and retain the draft in undo.
 assert.ok(await page.evaluate(()=>!!document.querySelector('.device .fault')))
 assert.equal(await guitar.getAttribute('aria-disabled'),'true')
 assert.equal(await audio.getAttribute('aria-valuetext'),korean?'음량 확인 불가':'Volume unavailable')
 assert.equal(await audio.locator('b').textContent(),'—')
 const savedCount=await page.evaluate(()=>window.adjustCount)
 await page.evaluate(()=>{window.deviceTone={...fields(tone),name:'Hardware'}})
 await click('cab3')
 assert.equal(await page.evaluate(()=>window.adjustCount),savedCount)
 await page.evaluate(async()=>{
   window.linked=window.disconnected=false;window.failRead=true;await poll()
 })
 assert.ok(await page.evaluate(()=>port&&!ready&&!!document.querySelector('.device .fault')))
 await page.evaluate(()=>{window.failRead=false})
 await page.waitForSelector('.device .found',{timeout:4500})
 await page.waitForSelector('[data-channel=GuitarVolume][aria-disabled=false]')
 assert.ok(await page.evaluate(()=>window.outputWrites.length===5&&window.levels.AudioVolume===.2))
 assert.ok(await page.evaluate(()=>ready&&sameTone(tone,fromDevice(window.deviceTone))&&undo.at(-1).data.tone.THRGroupCab.SpkSimType===3))
 assert.equal(await page.evaluate(()=>window.adjustCount),savedCount)
 await click('page2');await click('right')
 assert.equal(await page.evaluate(()=>window.adjustCount),savedCount+1)
 // Exercise off-grid input, normal/fine motion and a modifier change during a drag.
 await page.evaluate(()=>{group(2).Drive=.5799;render()})
 await drive.focus()
 await page.keyboard.press('ArrowUp')
 assert.equal(await val(),.58)
 await page.keyboard.down('Shift')
 await page.keyboard.press('ArrowUp')
 assert.equal(await val(),.581)
 assert.equal(await drive.locator('output').textContent(),'5.81')
 assert.equal(await page.evaluate(()=>adjusted['Amp.Drive']),.581)
 await page.keyboard.up('Shift')
 assert.equal(await drive.locator('output').textContent(),'5.8')
 const pos=await drive.boundingBox()
 const dragTo=delta=>page.mouse.move(pos.x+30,pos.y+40-delta)
 await dragTo(0);await page.mouse.down()
 await dragTo(4);assert.equal(await val(),.6)
 await page.keyboard.down('Shift')
 await dragTo(6);assert.equal(await val(),.601)
 await page.keyboard.up('Shift')
 await dragTo(8);await page.mouse.up()
 assert.equal(await val(),.61)
 assert.equal(await page.evaluate(()=>adjusted['Amp.Drive']),.61)
 await click('undo');assert.equal(await val(),.581)
 await click('page0')
 await page.evaluate(()=>{group(0).Thresh=-38;render()})
 await page.locator('[data-key=Thresh]').focus()
 await page.keyboard.press('ArrowDown')
 assert.equal(await page.evaluate(()=>adjusted['GuitarProc.Thresh']),-38.1)
 await page.keyboard.press('Shift+ArrowUp')
 assert.equal(await page.evaluate(()=>adjusted['GuitarProc.Thresh']),-38.09)
 // Deletion only affects the selected local entry, even in a filtered list.
 const special='Bright <A> & "B"'
 await click('save');await page.fill('dialog input',special);await click('store')
 const beforeDelete=await page.evaluate(()=>json([tone,origin,other,undo,redo,side,selectedSlot,window.adjustCount,window.writes]))
 await click('presets')
 await page.click('[data-act=local0]+.star')
 await page.click('[data-act=local1]+.star')
 for(const tab of [0,1,2,4]){
  await click('tab'+tab)
  assert.equal(await page.locator('.removePreset').count(),0)
 }
 await click('tab3')
 await page.fill('.search input','테스트')
 assert.equal(await page.locator('.removePreset').count(),1)
 await click('delete1')
 await click('cancelDelete')
 assert.equal(await page.locator('.search input').inputValue(),'테스트')
 assert.ok(await page.evaluate(()=>local.length===2&&favorites.size===2))
 await click('delete1')
 await page.evaluate(()=>window.failSave=true)
 await click('confirmDelete')
 await page.waitForSelector('[role=alert]:visible')
 assert.ok(await page.evaluate(()=>json(local)===saved&&local.length===2&&favorites.size===2))
 await page.evaluate(()=>window.failSave=false)
 await click('confirmDelete')
 assert.deepEqual(await page.locator('.list .pick b').allTextContents(),[special])
 assert.equal(await page.locator('[data-act=tab3] small').textContent(),'1')
 assert.equal(await page.locator('[data-act=tab4] small').textContent(),'1')
 assert.deepEqual(await page.evaluate(()=>JSON.parse(sessionStorage.favorites)),['local:'+special])
 await click('delete0')
 assert.equal(await page.locator('[data-act=confirmDelete]').textContent(),korean?'삭제':'Delete')
 assert.ok((await page.locator('#delete-question').textContent()).includes(special))
 await page.keyboard.press('Escape')
 assert.equal(await page.locator('.list .pick').count(),1)
 await click('delete0');await click('confirmDelete')
 assert.ok(await page.evaluate(()=>modal.open&&!local.length&&!favorites.size&&saved==='[]'&&$('.list p').textContent===ui.emptyUser))
 assert.equal(await page.evaluate(()=>json([tone,origin,other,undo,redo,side,selectedSlot,window.adjustCount,window.writes])),beforeDelete)
 await click('close')
 await page.reload()
 await page.waitForSelector('.device .found')
 assert.ok(await page.evaluate(()=>!local.length&&!favorites.size))
 console.log('PASS',locale,'local deletion, cancel, failed write, favorites cleanup, unchanged tone and memory, reload')
 // Startup with no Yamaha resources must still connect directly.
 await page.goto('about:blank')
 await page.goto(url+'#no-yamaha')
 await page.waitForSelector('.device .found')
 assert.ok(await page.evaluate(()=>factory.length===41&&ready&&readback&&window.reads===1&&!window.adjusted))
 await page.evaluate(()=>{window.deviceTone={...fields(tone),name:'Hardware'};window.failAdjust=window.failRead=true})
 await hold()
 await click('right')
 // A slow write by itself must never flash the progress indicator.
 await page.waitForTimeout(600)
 assert.ok(await page.evaluate(()=>working&&document.querySelector('main').inert&&!document.querySelector('#applying.show')))
 assert.equal(await page.isVisible('#applying span'),false)
 await finish()
 await page.waitForSelector('.device .fault')
 assert.ok(await page.evaluate(()=>!ready&&!modal.open&&!document.querySelector('#notice').classList.contains('show')))
 await page.evaluate(()=>{window.failAdjust=window.failRead=false})
 await page.waitForSelector('.device .found',{timeout:4500})
 assert.ok(await page.evaluate(()=>ready&&window.adjustCount===1&&sameTone(tone,fromDevice(window.deviceTone))))
 await click('right')
 assert.ok(await page.evaluate(()=>ready&&window.adjustCount===2))
 await hold()
 const dial=page.locator('[data-key=Drive]')
 await dial.focus()
 await page.keyboard.press('ArrowDown')
 assert.equal(await page.isVisible('#applying span'),false)
 await page.keyboard.press('ArrowDown')
 assert.ok(await page.isVisible('#applying.show span'))
 await finish()
 assert.ok(await page.evaluate(()=>document.activeElement.dataset.key==='Drive'&&window.adjustCount===3))
 // Catalogs, model search, navigation, and USER MEMORY use a simulated amp.
 assert.ok(await page.evaluate(()=>artist.length===24&&sheet.length===191&&
  [...factory,...artist,...sheet].every(p=>sameTone(p,fromDevice(fields(p))))))
 await click('presets')
 assert.deepEqual(await page.evaluate(()=>all('.tabs button').map(b=>b.title)),korean?['Yamaha','아티스트','커뮤니티','사용자','즐겨찾기']:['Yamaha','Artists','Community','My Presets','Favorites'])
 for(const [tab,count] of [[0,41],[1,24],[2,191],[3,0],[4,0]]){
  await click('tab'+tab)
  assert.equal(await page.locator('.list .pick').count(),count)
  assert.ok(await page.evaluate(tab=>{
   const list=banksOfPresets()[tab][2]
   return all('.list .pick').every(b=>{
    const p=list[Number(b.dataset.act.match(/\d+$/)[0])]
    const indicators=b.querySelectorAll('.effectStatus i')
    return indicators.length===5&&[0,1,4,5,6].every((group,i)=>
     indicators[i].classList.contains('on')===p.data.tone[groups[group]]['@enabled'])&&b.scrollWidth<=b.clientWidth
   })
  },tab))
  assert.ok(await page.evaluate(()=>all('.list section').every((section,i,sections)=>{
   const heading=section.querySelector('h3')
   const order=el=>ampOrder.findIndex(a=>el.querySelector('h3').textContent.startsWith(a.channel+a.bank))
   return order(section)>=0&&(!i||order(section)>order(sections[i-1]))&&
    section.querySelectorAll('.pick').length===Number(heading.querySelector('small').textContent)
  })))
 }
 const countBeforeStars=await page.evaluate(()=>window.adjustCount)
 for(const [tab,item] of [[0,'factory0'],[1,'artist1'],[2,'sheet0']]){
  await click('tab'+tab)
  await page.click('[data-act='+item+']+.star')
  assert.ok(await page.evaluate(()=>modal.open))
 }
 await click('tab4')
 assert.equal(await page.locator('.list .pick').count(),3)
 assert.equal(await page.locator('.star[aria-pressed=true]').count(),3)
 await shot('Favorites')
 await click('channel1')
 assert.ok(await page.evaluate(()=>all('.list h3').every(el=>el.textContent.startsWith('Clean'))))
 await click('channel0')
 await page.click('[data-act=starred0]+.star')
 assert.equal(await page.locator('.list .pick').count(),2)
 assert.equal(await page.evaluate(()=>window.adjustCount),countBeforeStars)
 for(const [tab,name] of [['tab0','Hamamatsu Blues'],['tab2','JCM800']]){
  await click(tab)
  await page.fill('dialog input','Yamaha 2×12')
  assert.deepEqual(await page.locator('.list .pick b').allTextContents(),[name])
  assert.equal(await page.locator('.list .pick small').textContent(),'Yamaha 2×12')
 }
 await page.fill('dialog input','')
 await click('channel3')
 assert.deepEqual(await page.locator('.list h3 strong').allTextContents(),['Classic','Boutique','Modern'])
 await shot('LeadGroups')
 await click('family2')
 assert.equal(await page.locator('.list h3').count(),1)
 assert.ok(await page.evaluate(()=>$('.list h3').textContent.startsWith('LeadBoutique')))
 await page.fill('dialog input','no-such-preset')
 assert.equal(await page.locator('.list .pick').count(),0)
 await page.fill('dialog input','')
 await click('channel1')
 assert.ok(await page.evaluate(()=>$('.families .active').dataset.act==='family0'&&all('.list h3').every(h=>h.textContent.startsWith('Clean'))))
 await click('tab1')
 assert.equal(await page.locator('.list button span').count(),0)
 await shot('Artist')
 await page.fill('dialog input','Novelbright')
 assert.equal(await page.locator('.list .pick').count(),3)
 await click('artist2')
 assert.ok(await page.evaluate(()=>!modal.open&&json(tone)===json(artist[2])))
 await click('next')
 assert.ok(await page.evaluate(()=>json(tone)===json(artist[4])))
 await click('next')
 await click('presets')
 assert.equal(await page.locator('.search input').inputValue(),'Novelbright')
 await click('channel2');await click('family1')
 assert.equal(await page.locator('.list .pick').count(),1)
 await click('artist3')
 await click('prev')
 assert.ok(await page.evaluate(()=>currentTab===1&&json(tone)===json(artist[3])))
 await click('assign')
 await shot('Assign')
 await page.fill('dialog input','가'.repeat(22));await click('slot2')
 assert.ok(await page.isVisible('dialog.slots'))
 await page.fill('dialog input','Test tone');await click('slot2');await click('close')
 assert.ok(await page.evaluate(()=>!window.writes))
 await click('assign');await page.fill('dialog input','Test tone');await click('slot2');await click('continue')
 assert.ok(await page.evaluate(()=>window.writes===1&&window.memories.every((t,i)=>t.name===(i===2?'Test tone':'Memory '+(i+1)))))
 await click('toggle4')
 await click('recall0')
 assert.ok(await page.evaluate(()=>!modal.open&&selectedSlot===0&&!pending()))
 await click('recall2')
 assert.ok(await page.evaluate(()=>{
  const slot=$('[data-act=recall2].active')
  return slot&&getComputedStyle(slot).color!==getComputedStyle(slot).backgroundColor
 }),'Selected USER MEMORY number must remain visible')
 assert.ok(await page.evaluate(()=>window.writes===1&&tone.data.meta.name==='Test tone'&&sameTone(tone,artist[3])))
 await page.evaluate(()=>{window.failWrite=true})
 await click('assign');await click('slot3');await click('continue')
 assert.ok(await page.evaluate(()=>window.writes===2&&!ready&&document.querySelector('[data-act=assign]').disabled))
 await page.waitForSelector('.device .found',{timeout:4500})
 assert.ok(await page.evaluate(()=>window.writes===2&&memory[3].data.meta.name==='Memory 4'))
 // Render without dispatching edits so the same tone can exercise every skin.
 for(const [width,height] of [[960,618],[1350,834],[960,900]]){
   await page.setViewportSize({width,height})
   const failures=await page.evaluate(()=>{
     const problems=[]
     if(new Set(all(".memory button").map(el=>el.getBoundingClientRect().top)).size!==1)problems.push("memory alignment")
     const appName="THR'd Party Remote"
     if(document.title!==appName||$('.brand').textContent!==appName||!$('.brand').clientWidth)problems.push('app name')
     const deviceLabel=$('.device button')
     const originalLabel=deviceLabel.lastChild.nodeValue
     deviceLabel.lastChild.nodeValue=ui.reconnecting
     if($('header').scrollWidth>innerWidth||$('.brand').getBoundingClientRect().right>$('.rack').getBoundingClientRect().left||
        $('.device').getBoundingClientRect().right>innerWidth||$('.device button').scrollHeight>$('.device button').clientHeight)
       problems.push('header overflow')
     deviceLabel.lastChild.nodeValue=originalLabel
     if(document.querySelector('.memory').getBoundingClientRect().bottom>document.querySelector('header').getBoundingClientRect().bottom)problems.push('button overflow')
     function exposed(el){
       const r=el.getBoundingClientRect()
       return r.width>0&&r.height>0&&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
     }
     const wall=()=>getComputedStyle($('main'),'::before')
     const floor=()=>getComputedStyle($('.stage'),'::before')
     const skins=new Set()
     for(const i of [0,1,4,5,6]){
       screen=i
       Object.entries(effects[i]).forEach(([id,[name,...keys]],n)=>{
         chooseFX(n);render()
         const body=$('.fx'),rect=body.getBoundingClientRect(),stage=$('.stage').getBoundingClientRect()
         const controls=all('.fx .dial,.fx .foot,.choices button')
         // Measure the text itself, including short names like Hall.
         const range=document.createRange()
         range.selectNodeContents($('.chooser > span'))
         const bounds=range.getBoundingClientRect(),center=(bounds.left+bounds.right)/2
         const arrows=all('.chooser > button').map(el=>el.getBoundingClientRect())
         if(Math.abs(center-innerWidth/2)>1||arrows.length===2&&Math.abs((arrows[0].right+arrows[1].left)/2-center)>1)
           problems.push('off-center effect '+id)
         skins.add(id)
         if(!body.classList.contains(pedalDesigns[id])||$('.picker .reference'))problems.push('pedal layout '+id)
         if(!all('.fx .wheel').every(exposed))problems.push('covered knob '+id)
         if(wall().transform!=='none'||!wall().backgroundImage.includes('walnut.png')||floor().content!=='none'||
            !body.classList.contains(id)||$('.fxname').textContent!==name||
            all('.fx .leadCable').length!==2||!$('.fx .led')||!controls.every(exposed)||
            json(all('.fx .dial').map(d=>d.dataset.key))!==json(keys))problems.push('pedal controls '+id)
         if(['StereoSquareChorus','TapeEcho','L6DigitalDelay'].includes(id)){
           const dials=all('.fx .dial'),wheels=all('.fx .wheel').map(el=>el.getBoundingClientRect())
           if(rect.width/rect.height>.7||wheels.length!==5||wheels.some(r=>r.width<28))problems.push('compact size '+id)
           const rows=new Set(wheels.map(r=>Math.round(r.y)))
           if(rows.size!==(id==='StereoSquareChorus'?2:1))problems.push('control rows '+id)
           const boxes=dials.map(d=>d.querySelector('label').getBoundingClientRect()).concat(wheels)
           if(boxes.some((a,i)=>boxes.slice(i+1).some(b=>a.left<b.right&&b.left<a.right&&a.top<b.bottom&&b.top<a.bottom)))problems.push('control overlap '+id)
         }
         const limit=$('.choices button')?$('.choices').getBoundingClientRect().top:stage.bottom
         if(rect.top<stage.top||rect.bottom>limit||rect.width>stage.width||
            all('.fx .dial,.foot,.fxname,.digits,.waveStamp,.fx .dial label').some(el=>{
             const r=el.getBoundingClientRect()
             return r.left<rect.left||r.right>rect.right||r.top<rect.top||r.bottom>rect.bottom
            }))problems.push('pedal bounds '+id)
       })
     }
     if(skins.size!==12)problems.push('missing pedal')
     screen=2
     const brands=/Marshall|Fender|Mesa|VOX|Matchless|EVH|KRANK|Yamaha|JCM\s*800|Blondie/i
     const plexis={}
     for(const a of amps){
       group(2)['@asset']=a.id
       render()
       const dials=all('.stack .dial')
       if(!$('.stack.'+a.design)||dials.length!==5||!dials.every(exposed))problems.push(a.id)
       if($('.badge').textContent!==a.channel||brands.test($('.head').textContent)||!$('.reference').textContent.includes(a.ref))problems.push(a.id+' badge')
       if(a.channel==='Lead'){
         if(a.bank==='Modern'&&$('.switches strong').firstChild.textContent!==a.channel)problems.push(a.bank+' lead label')
         if(a.bank!=='Modern'){
           const head=$('.head').getBoundingClientRect(),panel=$('.face').getBoundingClientRect()
           plexis[a.bank]={head,panel,cover:getComputedStyle($('.trim')).backgroundImage}
           if(panel.width>=head.width*.8||!$('.switches em'))problems.push(a.bank+' controls')
         }
         if(all('.sockets b').length!==(a.bank==='Modern'?2:4))problems.push(a.bank+' sockets')
         if(!!$('.switches strong')!==(a.bank==='Modern'))problems.push(a.bank+' panel')
       }
     }
     if(wall().transform==='none'||floor().content!=='none')problems.push('amp wall')
     const {Classic:c,Boutique:b}=plexis
     if(c.cover!==b.cover||Math.abs(b.head.width/c.head.width-665/750)>.01||
        Math.abs(c.head.bottom-b.head.bottom)>1||Math.abs(c.panel.width-b.panel.width)>1)
       problems.push('Plexi finish or proportions')
     function checkCabBadge(){
       const cloth=$('.cloth'),panelHeight=parseFloat(getComputedStyle(cloth,'::before').height)
       const top=cloth.getBoundingClientRect().top
       const bottom=Math.min(top+panelHeight,$('footer').getBoundingClientRect().top)
       const badge=cloth.querySelector('span').getBoundingClientRect()
       if(Math.abs((badge.top+badge.bottom-top-bottom)/2)>1||badge.top<top||badge.bottom>bottom)
         problems.push(pages[screen]+' '+title(3)+' badge alignment')
     }
     for(const i of [8,9,10]){
       group(3).SpkSimType=i
       render()
       checkCabBadge()
     }
     screen=3
     for(const a of amps){
       group(2)['@asset']=a.id
       group(3).SpkSimType=0
       render()
       const head=$('.cabview .stack.'+a.design)
       const scales=all('.miniDial .scale')
       if(!head||!exposed(head)||head.querySelector('.badge').textContent!==a.channel||
          scales.length!==5||!scales.every((el,i)=>el.style.getPropertyValue('--deg')===group(2)[ampKnobs[i]]*280-140+'deg'))
        problems.push(a.id+' cabinet head')
     }
     group(2)['@asset']=amps[2].id
     let baseline
     cabs.forEach(([name],i)=>{
       group(3).SpkSimType=i
       render()
       const cabinet=$('.cabview .speaker,.cabview .noCab')
       const head=$('.cabview .head').getBoundingClientRect()
       const box=cabinet.getBoundingClientRect(),stage=$('.stage').getBoundingClientRect()
       const seam=stage.top+parseFloat(floor().top)
       baseline??=box.bottom
       if(Math.abs(box.bottom-baseline)>1||seam<=head.top||seam>=box.bottom||
          floor().transform==='none'||!floor().backgroundImage.includes('walnut.png'))problems.push(name+' floor')
       if(head.top<stage.top||box.bottom>stage.bottom||head.bottom>box.top||box.top-head.bottom>10||
          Math.abs(head.x+head.width/2-box.x-box.width/2)>1||!exposed($('.cabview .stack')))
         problems.push(name+' rig layout')
       if(i===8||i===10)checkCabBadge()
       if(!$('.reference').textContent.includes(cabs[i][1]))problems.push(name+' reference')
       if(name!=='Bypass'&&cabinet.textContent.trim()!==name.split(' ').slice(0,-1).join(' '))problems.push(name+' cabinet badge')
       if(!cabinet||!exposed(cabinet)||all('.cabview .cloth b').length!==(parseInt(name.split(' ').pop())||0)
          ||!all('.cabview .cablist button').every(exposed))problems.push(name)
     })
     return problems
   })
   assert.deepEqual(failures,[])
 }
 await page.reload()
 await page.waitForSelector('.device .found')
 await click('presets');await click('tab4')
 assert.equal(await page.locator('.list .pick').count(),2)
 await click('starred0')
 assert.ok(await page.evaluate(()=>currentTab===4&&json(tone)===json(artist[1])))
 await click('next')
 assert.ok(await page.evaluate(()=>json(tone)===json(sheet[0])))
 await click('presets')
 await page.click('[data-act=starred0]+.star')
 await page.click('[data-act=starred0]+.star')
 assert.equal(await page.locator('.list .pick').count(),0)
 assert.equal(await page.locator('.tabs .active small').textContent(),'0')
 await click('close')
 await click('page5')
 await click('fx0')
 const foot=page.locator('.fx .foot')
 if(await foot.getAttribute('aria-pressed')==='true')await foot.click()
 assert.ok(await page.evaluate(()=>$('.TapeEcho.compact')&&!$('.delayTime')&&!$('.TapeEcho.lit')))
 const beforeEffect=await page.evaluate(()=>fields(tone))
 await foot.click()
 assert.deepEqual(await page.evaluate(()=>adjusted),{...beforeEffect,'GuitarProc.FX3Enable':1})
 assert.ok(await page.evaluate(()=>!!$('.TapeEcho.lit')))
 await shot('TapeEcho')
 for(const key of ['Feedback','Time']){
  const value=await page.evaluate(k=>group(5)[k],key)
  await page.locator('.fx [data-key='+key+']').focus()
  await page.keyboard.press(value<.9?'ArrowUp':'ArrowDown')
  assert.ok(await page.evaluate(([k,v])=>group(5)[k]!==v&&adjusted['FX3.'+k]===group(5)[k],[key,value]))
 }
 await click('fx1')
 const time=page.locator('.fx [data-key=Time]')
 await time.focus();await page.keyboard.down('Shift');await page.keyboard.press('ArrowUp')
 assert.ok(await page.evaluate(()=>$('.delayTime').getAttribute('aria-label')==='Time '+display('Time',adjusted['FX3.Time'],true)))
 await page.keyboard.up('Shift')
 assert.ok(await page.evaluate(()=>$('.delayTime').getAttribute('aria-label')==='Time '+display('Time',group(5).Time)))
 await shot('DigitalDelay')
 await foot.click()
 assert.ok(await page.evaluate(()=>!enabled(5)&&!$('.fx.lit')&&adjusted['GuitarProc.FX3Enable']===0))
 await click('page6');await click('fx1')
 await page.locator('.bankFoot.right').click()
 assert.ok(await page.evaluate(()=>$('.LargePlate1')&&group(6)['@asset']==='LargePlate1'))
 await page.locator('.bankFoot.left').click()
 assert.ok(await page.evaluate(()=>$('.SmallRoom1')&&group(6)['@asset']==='SmallRoom1'))
 await page.locator('.fx [data-key=Decay]').focus()
 await page.keyboard.down('Shift');await page.keyboard.press('ArrowDown')
 assert.ok(await page.evaluate(()=>$('.decayTime').getAttribute('aria-label')==='Decay '+display('Decay',group(6).Decay,true)))
 await page.keyboard.up('Shift')
 assert.ok(await page.evaluate(()=>$('.decayTime').getAttribute('aria-label')==='Decay '+display('Decay',group(6).Decay)))
 const reverbOn=await page.evaluate(()=>enabled(6))
 await page.locator('.space .switchrow .foot').click()
 assert.ok(await page.evaluate(on=>enabled(6)!==on&&!!$('.SmallRoom1'),reverbOn))
 await click('page0')
 const gateOn=await page.evaluate(()=>enabled(0))
 await page.locator('.compact .foot').click({position:{x:14,y:14}})
 assert.notEqual(await page.evaluate(()=>enabled(0)),gateOn)
 // Load local text via the same startup reply as the native host.
 const custom={amp:{THR10_Lead:'  A & B <svg>  ',THR10C_Deluxe:7,THR10_Brit:'   '},
  cabinet:{'British 4×12':'North','British 2x12':'West','Bypass':'Hidden'}}
 for(const config of [JSON.stringify(custom),'{broken']){
  await page.evaluate(value=>{sessionStorage.customLabels=value},config)
  await page.reload()
  await page.waitForSelector('.device .found')
  const result=await page.evaluate(()=>{
   group(2)['@asset']='THR10_Lead'
   group(3).SpkSimType=0
   const before=json(tone),badges=[]
   for(screen of [2,3]){
    render()
    badges.push([$('.badge').textContent,$('.cloth span').textContent])
    if($('.badge svg')||title(2)!=='Lead'||title(3)!=='British 4×12')throw Error('Unexpected badge markup or title')
   }
   if(json(tone)!==before||json(designerCatalog()).includes('A & B')||window.adjustCount)throw Error('Label leaked into tone or catalog')
   group(2)['@asset']='THR10C_Deluxe'
   group(3).SpkSimType=8
   render()
   badges.push([$('.badge').textContent,$('.cloth span').textContent])
   group(2)['@asset']='THR10_Brit'
   group(3).SpkSimType=16
   render()
   badges.push([$('.badge').textContent,$('.noCab').textContent])
   return badges
  })
  const pair=config==='{broken'?['Lead','British']:['A & B <svg>','North']
  assert.deepEqual(result,[pair,pair,['Clean',config==='{broken'?'British':'West'],['Lead','Cabinet bypass']])
 }
 console.log('PASS local badge text, fallback, both views and unchanged tone data')
 await page.evaluate(()=>{
  sessionStorage.customLabels=JSON.stringify({amp:{THR10_Lead:'Blue/Gold',THR10_Brit:'Blue/Gold'},cabinet:{'British 4x12':'Blue/Gold'}})
  const logo=color=>btoa(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 30" onload="parent.bad=true"><path fill="${color}" d="M0 0h100L50 30Z"/></svg>`)
  sessionStorage.logos=JSON.stringify({'blue-gold':logo('gold'),'British 4x12':logo('white'),THR10_Brit:btoa('broken')})
 })
 await page.reload()
 await page.waitForSelector('.device .found')
 for(const view of [2,3]){
  await page.evaluate(view=>{
   screen=view;group(2)['@asset']='THR10_Lead';group(3).SpkSimType=0;render()
  },view)
  await page.waitForFunction(()=>all('.local-logo img').length===2)
  assert.ok(await page.evaluate(()=>{
   const [amp,cab]=all('.local-logo img')
   return amp.complete&&cab.complete&&amp.naturalWidth&&amp.src!==cab.src&&amp.alt==='Blue/Gold'&&
    !window.bad&&!$('.local-logo svg')&&!json(tone).includes('Blue/Gold')&&!json(designerCatalog()).includes('Blue/Gold')&&!window.adjustCount
  }))
 }
 await page.evaluate(()=>{group(2)['@asset']='THR10_Brit';group(3).SpkSimType=16;render()})
 await page.waitForFunction(()=>document.images.length===0)
 assert.deepEqual(await page.evaluate(()=>[$('.grille .badge').textContent,$('.noCab').textContent]),['Blue/Gold','Cabinet bypass'])
 console.log('PASS isolated local images, per-model override, malformed fallback, bypass')
 assert.equal(errors.length,0)
 console.log('PASS',factory.length,'factory presets, 24 artist settings, 191 community presets, effect status, favorites, channel and bank groups, filtered navigation, USER MEMORY recall and assignment, 24 amp designs, cabinet head previews, 12 pedal designs, compact five-knob layouts, tape controls, delay and decay displays, reverb navigation, footswitch, studio wall and pedal floor, 17 grounded cabinet settings, silent slow writes, repeat-only indicator, input lock, stepped drag and arrows, Shift precision, direct recall, undo/redo, A/B, models, bypass, save, import/export, automatic preset switching, Lead gate defaults, red/green recovery, no write replay, startup without Yamaha resources')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
