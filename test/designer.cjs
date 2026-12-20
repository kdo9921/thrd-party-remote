const windows=process.env.THR_TEST_WINDOWS==='1'
const assert=require('node:assert/strict')
const {chromium}=require('playwright')
const {pathToFileURL}=require('node:url')
const locale=process.env.THR_TEST_LOCALE||'ko-KR'
const korean=locale==='ko-KR'
;(async()=>{
 const browser=await chromium.launch()
 try{
  const page=await browser.newPage({locale,viewport:{width:960,height:618}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e))
  page.setDefaultTimeout(3500)
  await page.addInitScript(()=>{
   window.writes=[]
   window.catalogs=[
    [{slug:'alpha',name:'First model'},{slug:'beta',name:'Second & <alternate>'}],
    [{slug:'other',name:'Other model'}]
   ]
   window.used=[]
   window.gearCatalogs=[]
   window.profile={accounts:[],current:-1,enabled:false}
   window.webkit={messageHandlers:{studio:{postMessage:async arg=>{
    switch(arg.action){
     case 'init':return {factory:[],local:'[]'}
     case 'status':return 'ready'
     case 'outputs':return {GuitarVolume:.35,AudioVolume:.4}
     case 'read':return {...fields(starter()),name:'Secret name'}
     case 'adjust':writes.push(arg.target);return arg.target
     case 'memories':return []
     case 'dirty':case 'aiCancel':return true
     case 'aiStatus':return profile
     case 'aiLogin':return window.profile={accounts:['Test · 1','Test · 2'],current:0,enabled:true,welcome:true}
     case 'aiWelcome':profile.welcome=false;return profile
     case 'aiLogout':profile.current=-1;profile.enabled=false;return profile
     case 'aiSelect':return window.profile={...profile,current:arg.index}
     case 'aiModels':
      if(arg.index!==profile.current)throw Error('Wrong model catalog')
      if(window.failModels)throw Error('Offline')
      return structuredClone(catalogs[arg.index])
     case 'aiGenerate':
      if(arg.index!==profile.current)throw Error('Wrong account')
      const models=structuredClone(catalogs[arg.index])
      if(arg.model&&!models.some(m=>m.slug===arg.model))return {models}
      used.push(arg.model)
      gearCatalogs.push(arg.catalog)
      window.request=JSON.parse(arg.input)
      if(window.hold)await new Promise(r=>window.finish=r)
      return {models,result:JSON.stringify(window.result)}
     default:throw Error('Unexpected '+arg.action)
    }
   }}}}
  })
  await page.goto(windows?await require('./windows.cjs')(page):pathToFileURL(process.cwd()+'/web/index.html').href)
  if(windows)assert.ok(await page.evaluate(()=>window.thrWindows))
  const click=a=>page.click('[data-act="'+a+'"]')
  const send=async (prompt,result)=>{
   await page.evaluate(r=>window.result=r,result)
   await page.fill('#ai-prompt',prompt)
   await click('aiGenerate')
  }
  const sample={name:'Midnight Blue',reason:'잔향을 더하고 선명한 고음을 살렸어요.',changes:{
   amp:{model:'Boutique Clean',Gain:4.2,Master:4.1},cabinet:'American 2×12',
   delay:{model:'Digital Delay',enabled:true,Time:2,Feedback:1,Bass:4,Treble:5,Mix:2}}}
  await page.waitForSelector('.device .found')
  for(const width of [1440,1331,1231,1111,1011,960]){
   await page.setViewportSize({width,height:618})
   assert.ok(await page.evaluate(()=>{
    const ai=document.querySelector('.designer-open'),box=ai.getBoundingClientRect()
    const outputs=document.querySelector('.outputs'),last=outputs.lastElementChild.getBoundingClientRect()
    const compare=document.querySelector('.compare'),device=document.querySelector('.device').getBoundingClientRect()
    return compare.nextElementSibling===ai&&compare.getBoundingClientRect().right<box.left&&
     box.right<device.left&&device.right<outputs.getBoundingClientRect().left&&last.right<=innerWidth&&
     ai.contains(document.elementFromPoint(box.left+box.width/2,box.top+box.height/2))
   }),'AI button position at '+width)
   if(width===1440||width===960)await page.locator('header').screenshot({path:'build/ai-header-'+width+'.png'})
  }
  const original=await page.evaluate(()=>json(tone))
  await click('designer')
  await page.waitForSelector('[data-act=aiLogin]')
  await page.screenshot({path:'build/ai-start.png'})
  await click('aiExample0');await click('aiLogin');await click('aiWelcome')
  const picker=page.locator('#ai-model')
  assert.deepEqual(await picker.locator('option').allTextContents(),[(korean?'자동':'Auto')+' · First model','First model','Second & <alternate>'])
  assert.equal(await picker.inputValue(),'')
  await page.fill('#ai-guitar','Strat')
  await page.fill('#ai-pickup','Neck')
  await send('블루스',sample)
  await page.waitForSelector('[data-act=aiApply]')
  assert.equal(await page.locator('[data-act=aiApply]').innerText(),korean?'적용':'Apply')
  assert.deepEqual(await page.evaluate(()=>used),[''])
  const fixed=await page.evaluate(()=>gearCatalogs[0])
  const gear=JSON.parse(fixed)
  assert.equal(Object.keys(gear.amp).length,24)
  assert.equal(Object.keys(gear.cabinet).length,17)
  assert.equal(gear.amp['Classic Lead'],'Marshall 1959SLP · 100 W')
  assert.equal(gear.cabinet['British 4×12'],'Marshall 1960A')
  assert.equal(gear.cabinet['Yamaha 2×12'],'Yamaha F100-212')
  assert.equal(gear.cabinet.Bypass,'Cabinet off')
  assert.ok(await page.evaluate(()=>cabs.every(([name,ref])=>JSON.parse(gearCatalogs[0]).cabinet[name]===ref)))
  assert.deepEqual(gear.delay['Digital Delay'],['Time','Feedback','Bass','Treble','Mix'])
  assert.deepEqual(await page.evaluate(()=>Object.keys(request)),['responseLanguage','guitar','pickup','base','previousRequest','request'])
  assert.equal(await page.evaluate(()=>request.responseLanguage),korean?'Korean':'English')
  assert.ok(!fixed.includes('Secret name')&&!fixed.includes('Strat')&&!fixed.includes('블루스'))
  await picker.selectOption('beta')
  await page.screenshot({path:'build/ai-suggestion.png'})
  assert.ok(await page.evaluate(()=>request.guitar==='Strat'&&request.pickup==='Neck'&&!json(request).includes('Secret name')&&
    !writes.length&&modal.scrollWidth===modal.clientWidth&&modal.scrollHeight===modal.clientHeight))
  await click('aiApply')
  assert.ok(await page.evaluate(()=>side===0&&other===null&&writes.length===1&&writes[0].Amp==='THR10C_BJunior2'&&
   writes[0]['GuitarProc.SpkSimType']===7&&writes[0]['Amp.Drive']===.42&&writes[0].FX3==='L6DigitalDelay'))
  await click('designer')
  assert.equal(await picker.inputValue(),'beta')
  await send('고음만 줄여줘',{...sample,changes:{amp:{Treble:2.1}}})
  await page.waitForSelector('[data-act=aiApply]')
  assert.deepEqual(await page.evaluate(()=>used),['','beta'])
  assert.equal(await page.evaluate(()=>gearCatalogs[1]),fixed)
  assert.equal(await page.evaluate(()=>request.base.cabinet),'American 2×12')
  assert.ok(await page.evaluate(()=>request.base.amp.Gain===4.2&&request.previousRequest==='블루스'))
  await click('aiApply')
  assert.ok(await page.evaluate(()=>side===0&&other===null&&writes.length===2&&writes[1]['Amp.Treble']===.21))
  const refined=await page.evaluate(()=>json(tone))
  await click('undo')
  assert.ok(await page.evaluate(()=>side===0&&writes.length===3&&writes[2]['Amp.Treble']===.5))
  await click('undo')
  assert.equal(await page.evaluate(()=>json(tone)),original)
  await click('redo');await click('redo')
  assert.equal(await page.evaluate(()=>json(tone)),refined)
  await click('B')
  assert.equal(await page.evaluate(()=>json(tone)),original)
  await click('designer')
  for(const changes of [{amp:{Gain:11}},{amp:{model:'Unknown'}},{cabinet:-1},{cabinet:'Marshall 1960A'},{reverb:{enabled:1}},{assign:1},{amp:{Master:'1'}}]){
   await send('test',{...sample,changes})
   await page.waitForSelector('.ai-message:not(:empty)')
   assert.equal(await page.locator('[data-act=aiApply]').count(),0)
  }
  await send('다른 톤',sample)
  const before=await page.evaluate(()=>writes.length)
  await click('aiApply')
  assert.ok(await page.evaluate(n=>!modal.open&&side===1&&writes.length===n+1&&writes.at(-1)['Amp.Drive']===.42,before))
  assert.equal(await page.evaluate(()=>json(other)),refined)
  await click('undo')
  assert.equal(await page.evaluate(()=>json(tone)),original)
  await click('A')
  assert.equal(await page.evaluate(()=>json(tone)),refined)
  const after=await page.evaluate(()=>writes.length)
  await click('designer')
  await page.selectOption('#ai-account','1')
  assert.equal(await picker.inputValue(),'')
  assert.equal(await picker.locator('option').count(),2)
  assert.equal(await page.inputValue('#ai-guitar'),'')
  await page.selectOption('#ai-account','0')
  assert.equal(await picker.inputValue(),'beta')
  await page.evaluate(()=>catalogs[0].pop())
  const calls=await page.evaluate(()=>used.length)
  await send('stale model',sample)
  await page.waitForSelector('.ai-message:not(:empty)')
  assert.equal(await page.evaluate(()=>used.length),calls)
  assert.equal(await picker.inputValue(),'')
  assert.equal(await page.inputValue('#ai-prompt'),'stale model')
  await page.evaluate(()=>catalogs[0]=[])
  await click('aiModels')
  assert.ok(await picker.isDisabled()&&await page.isDisabled('[data-act=aiGenerate]'))
  await page.evaluate(()=>window.failModels=true)
  await click('aiModels')
  assert.match(await page.innerText('.ai-message'),/Offline/)
  await page.evaluate(()=>{window.failModels=false;catalogs[0]=[{slug:'new',name:'Fresh'}]})
  await click('aiModels')
  assert.ok((await picker.locator('option:checked').textContent()).includes('Fresh'))
  await picker.selectOption('new')
  await page.evaluate(()=>window.hold=true)
  await send('cancel',sample)
  await page.waitForFunction(()=>!!window.finish)
  assert.ok(await picker.isDisabled())
  await click('aiCancel')
  await page.evaluate(()=>finish())
  await click('aiLogout')
  assert.ok(await page.evaluate(n=>writes.length===n&&!profile.enabled,after))
  assert.equal(await picker.count(),0)
  await click('aiLogin');await click('aiWelcome')
  assert.equal(await picker.inputValue(),'')
  assert.deepEqual(errors,[])
  console.log('PASS',locale,'automatic and manual models, switching accounts, refresh, stale choice, errors and logout')
  console.log('PASS Designer login UI, privacy, preview, follow-up, validated tone, in-place A/B edits, undo/redo, cancellation, logout')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
