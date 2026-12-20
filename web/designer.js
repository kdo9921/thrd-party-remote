'use strict'
// Only expose THR controls. Never send preset names, library files or device identifiers.
const designerBlocks=['gate','compressor','amp','cabinet','modulation','delay','reverb']
const designerLabel=k=>({'@wetDry':'Mix','@enabled':'enabled','Drive':'Gain'}[k]||k)
const ampTitle=a=>a.bank+' '+a.channel
function describeTone(p) {
 const blocks={}
 groups.forEach((g,i)=>{
  const obj=p.data.tone[g],id=obj['@asset']
  if(i===3){blocks.cabinet=cabs[obj.SpkSimType][0];return}
  const block={model:i===2?ampTitle(model(p)):effects[i][id][0]}
  for(const k of keys(i,id)){
   const v=obj[k]
   block[designerLabel(k)]=k==='@enabled'?v:Number((k==='Thresh'?v:v*10).toFixed(2))
  }
  blocks[designerBlocks[i]]=block
 })
 return blocks
}
function designerCatalog(){
 const result={
  amp:Object.fromEntries(amps.map(a=>[ampTitle(a),a.ref])),
  cabinet:Object.fromEntries(cabs.map(([name,reference])=>[name,reference]))
 }
 for(const i of [0,1,4,5,6]){
  result[designerBlocks[i]]=Object.fromEntries(Object.values(effects[i]).map(([name,...ks])=>[name,ks.map(designerLabel)]))
 }
 return result
}
// Only bundled model data belongs in the shared developer message.
const toneCatalog=json(designerCatalog(),null,2)
function decodeDesign(raw,base){
 const fail=()=>{throw Error(ui.badDesign)}
 const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)
 let r
 try{r=JSON.parse(raw.trim().replace(/^```(?:json)?\s*|\s*```$/gi,''))}catch{fail()}
 if(!object(r)||Object.keys(r).some(k=>!['name','reason','changes'].includes(k))||
    typeof r.name!=='string'||!r.name.trim()||new TextEncoder().encode(r.name).length>63||
    typeof r.reason!=='string'||!r.reason.trim()||r.reason.length>1000||!object(r.changes))fail()
 const p=copy(base)
 for(const [name,patch] of Object.entries(r.changes)){
  const i=designerBlocks.indexOf(name)
  if(i<0)fail()
  const g=groups[i],old=p.data.tone[g]
  if(i===3){
   const n=cabs.findIndex(c=>c[0]===patch)
   if(n<0)fail()
   old.SpkSimType=n
   continue
  }
  if(!object(patch))fail()
  let id=old['@asset']
  if(Object.hasOwn(patch,'model')){
   id=i===2?amps.find(a=>ampTitle(a)===patch.model)?.id:Object.keys(effects[i]).find(k=>effects[i][k][0]===patch.model)
   if(!id)fail()
  }
  const ks=keys(i,id),block={'@asset':id},switched=i!==2&&old['@asset']!==id
  if(Object.keys(patch).some(k=>k!=='model'&&!ks.map(designerLabel).includes(k)))fail()
  for(const k of ks){
   const label=designerLabel(k)
   if(!Object.hasOwn(patch,label)){
    if(switched&&k!=='@enabled')fail()
    block[k]=old[k];continue
   }
   const n=patch[label]
   if(k==='@enabled'){
    if(typeof n!=='boolean')fail()
    block[k]=n
   }else{
    if(!Number.isFinite(n)||(k==='Thresh'?n< -96||n>0:n<0||n>10))fail()
    block[k]=k==='Thresh'?Math.round(n*10)/10:Math.round(n*10)/100
   }
  }
  p.data.tone[g]=block
 }
 p.data.meta.name=r.name.trim()
 validate(p)
 if(sameTone(base,p))throw Error(ui.sameTone)
 return {p,reason:r.reason.trim()}
}

const designer=(()=>{
 const examples=[ui.dreamy,ui.solo,ui.space]
 let account={accounts:[],current:-1},draft,base,lastRequest='',prompt='',guitar='',pickup='',busy='',message='',ticket=0
 let models=[],modelNotice=''
 const selections=new Map()
 const selectedModel=()=>selections.get(account.current)||''
 const canCancel=()=>['Login','Generate','Models'].includes(busy)
 const busyLabel=()=>({Login:ui.signingIn,Generate:ui.generating,Logout:ui.signingOut,Models:ui.loadingModels})[busy]||ui.checkingAccount
 const visible=()=>modal.open&&modal.classList.contains('designer')
 const control=(key,text,cls='',disabled=false)=>button('ai'+key,text,text,cls,disabled)
 const link=()=>control('Usage',ui.usage,'ai-link')
 const input=(id,label,placeholder,v)=>`<label>${label}<input id="${id}" maxlength="80" placeholder="${placeholder}" value="${esc(v)}"></label>`
 function updateModels(list){
  models=list
  modelNotice=''
  if(selectedModel()&&!models.some(m=>m.slug===selectedModel())){
   selections.delete(account.current)
   modelNotice=ui.modelRemoved
  }
  if(!models.length)modelNotice=ui.noModels
 }
 function modelPicker(locked){
  const auto=models.length?ui.automatic+' · '+models[0].name:ui.automatic
  const choices=models.map(m=>`<option value="${esc(m.slug)}" ${m.slug===selectedModel()?'selected':''}>${esc(m.name)}</option>`).join('')
  return `<span class="ai-model"><label for="ai-model">${ui.model}</label>
   <select id="ai-model" ${locked||!models.length?'disabled':''}><option value="">${esc(auto)}</option>${choices}</select>
   ${ib('aiModels',ui.refreshModels,'RefreshCw','',locked)}</span>`
 }
 function preview(p){
  const data=describeTone(p)
  const effects=designerBlocks.filter(k=>data[k].enabled).map(k=>data[k].model)
  return `<div class="ai-preview">
   <div class="ai-kicker">${draft?'DESIGNED TONE':'CURRENT TONE'}</div>
   <strong>${esc(p.data.meta.name)}</strong>
   <div class="ai-rig">${esc(data.amp.model)} · ${esc(data.cabinet)}</div>
   <div class="ai-eq">${['Gain','Master','Bass','Mid','Treble'].map(k=>{
    const value=data.amp[k]
    return `<div>${k}<b>${value.toFixed(1)}</b><i style="--level:${value*10}%"></i></div>`
   }).join('')}</div>
   <div class="ai-effects">${effects.length?effects.map(s=>'<span>'+esc(s)+'</span>').join(''):ui.effectsOff}</div>
  </div>`
 }
 function draw(){
  const active=account.connected??account.enabled,readyAI=account.enabled,locked=!!busy
  const connection=`<div class="ai-account">
   ${account.accounts.length?`<select id="ai-account" aria-label="${ui.account}" ${locked?'disabled':''}><option value="-1">${ui.addAccount}</option>${account.accounts.map((a,i)=>`<option value="${i}" ${account.current===i?'selected':''}>${esc(a)}</option>`).join('')}</select>`:'<b>ChatGPT</b>'}
   ${readyAI?`<span class="ai-plan">${ui.plan}</span>`:''}
   ${link()}${active?control('Logout',ui.logout,'ai-link',locked):''}
  </div>`
  const body=`${connection}
   ${account.welcome?`<div class="ai-welcome">${ui.welcome}${control('Welcome',ui.ok,'primary',locked)}</div>`:''}
   <div class="ai-columns">
    <section>
     <label for="ai-prompt">${draft?ui.refine:ui.describe}</label>
     <textarea id="ai-prompt" maxlength="800" placeholder="${draft?ui.followUp:ui.example}">${esc(prompt)}</textarea>
     <div class="ai-inputs">${input('ai-guitar',ui.guitar,ui.guitarExample,guitar)}${input('ai-pickup',ui.pickup,ui.pickupExample,pickup)}</div>
     ${draft?`<div class="ai-last">${ui.recent} · ${esc(lastRequest)}</div>`:`<div class="ai-examples">${examples.map((s,i)=>control('Example'+i,s,'',locked)).join('')}</div>`}
    </section>
    <section>${preview(draft?.p||base)}
    ${draft?`<p class="ai-reason">${esc(draft.reason)}</p>`:`<p>${ui.preview}</p>`}</section>
   </div>
   <div role="status" class="ai-message">${esc(message||modelNotice||account.warning||'')}${message&&readyAI?control('Login',ui.loginAgain,'ai-link',locked):''}</div>
   <div class="ai-bottom">
    <small>${readyAI?ui.privacy:ui.planRequired}</small>
    ${locked?`<span class="ai-wait">${busyLabel()}</span>${control('Cancel',ui.cancel,'',!canCancel())}`:
     !readyAI?control('Login','Continue with ChatGPT','ai-login'):
     (draft?control('Reset',ui.reset):'')+control('Generate',draft?ui.retry:ui.generate,draft?'':'primary',!prompt.trim()||account.welcome||!models.length)+
     (draft?control('Apply',ui.apply,'primary',account.welcome||sameTone(draft.p,tone)):'')}
   </div>`
  const selector=readyAI&&!account.welcome?modelPicker(locked):''
  show('AI Tone Designer'+selector,body,'designer')
  const el=$('#ai-prompt')
  for(const field of modal.querySelectorAll('input,textarea')){
   field.disabled=locked
   field.oninput=()=>{
    prompt=el.value;guitar=$('#ai-guitar').value;pickup=$('#ai-pickup').value
    const generate=$('[data-act=aiGenerate]')
    if(generate)generate.disabled=!prompt.trim()||account.welcome||!models.length
   }
  }
  el.onkeydown=e=>{
   if(shortcut(e)&&e.key==='Enter'&&!e.isComposing){e.preventDefault();$('[data-act=aiGenerate]')?.click()}
  }
  const picker=$('#ai-account')
  if(picker)picker.onchange=()=>action('Select',Number(picker.value))
  const model=$('#ai-model')
  if(model)model.onchange=()=>{
   selections.set(account.current,model.value)
   if(modelNotice&&!message)$('.ai-message').textContent=account.warning||''
   modelNotice=''
  }
  if(!locked&&!account.welcome)el.focus({preventScroll:true})
 }
 function reset(){
  draft=null;lastRequest='';prompt='';message='';base=copy(tone)
 }
 function cancel(){
  ticket++
  if(canCancel())native('aiCancel').catch(()=>{})
  busy=''
 }
 modal.addEventListener('close',()=>{if(!modal.open)cancel()})
 async function action(key,index=account.current){
  if(key==='Usage')return native('aiUsage')
  if(key==='Cancel'){cancel();draw();return}
  if(busy)return
  if(key==='Reset'){reset();draw();return}
  if(key.startsWith('Example')){prompt=examples[Number(key.slice(-1))];draw();return}
  if(key==='Apply'&&draft){
   if(sameTone(draft.p,tone))return
   modal.close()
   remember(tone)
   tone=copy(draft.p)
   base=copy(tone)
   selectedSlot=-1
   render()
   return send()
  }
  if(key==='Select'&&index===-1)key='Login'
  if(key==='Generate'&&(!account.enabled||!prompt.trim()||account.welcome||!models.length))return
  const id=++ticket
  message=''
  busy=key
  draw()
  try{
   if(key==='Generate'){
    const source=draft?.p||base
    const input=json({
     responseLanguage:language==='ko'?'Korean':'English',
     guitar,pickup,base:describeTone(source),previousRequest:lastRequest,request:prompt.trim()
    })
    const reply=await native('aiGenerate',{index,input,catalog:toneCatalog,model:selectedModel()})
    if(id!==ticket||!visible())return
    updateModels(reply.models)
    if(reply.result===undefined)return
    draft=decodeDesign(reply.result,source);lastRequest=prompt.trim();prompt=''
    return
   }
   if(key!=='Models'){
    const updated=await native('ai'+key,{index})
    if(key==='Logout')selections.delete(index)
    if(id!==ticket||!visible())return
    if(key==='Logout'||(account.current!==-1&&updated.current!==account.current)){reset();guitar='';pickup=''}
    account=updated
    models=[];modelNotice=''
    if(key==='Login'&&!account.enabled)message=ui.noPlan
   }
   if(account.enabled&&!account.welcome){
    busy='Models'
    draw()
    const list=await native('aiModels',{index:account.current})
    if(id!==ticket||!visible())return
    updateModels(list)
   }
  }catch(e){if(id===ticket)message=e.message||String(e)}
  finally{if(id===ticket){busy='';if(visible())draw()}}
 }
 for(const key of ['Models','Generate','Apply','Login','Logout','Usage','Cancel','Reset','Welcome','Example0','Example1','Example2']){
  actions['ai'+key]=()=>action(key)
 }
 return ()=>{
  if(!base||json(base)!==json(tone))reset()
  return action('Status')
 }
})()
actions.designer=designer
