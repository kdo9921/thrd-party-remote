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
 const result={cabinet:cabs.map(c=>c[0])}
 for(const i of [0,1,4,5,6]){
  result[designerBlocks[i]]=Object.fromEntries(Object.values(effects[i]).map(([name,...ks])=>[name,ks.map(designerLabel)]))
 }
 result.amp=Object.fromEntries(amps.map(a=>[ampTitle(a),a.ref]))
 return result
}
function decodeDesign(raw,base){
 const fail=()=>{throw Error('지원하지 않는 모델이나 설정값이 포함돼 있어요. 다시 생성해 주세요.')}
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
 if(sameTone(base,p))throw Error('기존 톤과 같은 설정입니다. 원하는 차이를 조금 더 설명해 주세요.')
 return {p,reason:r.reason.trim()}
}

const designer=(()=>{
 const examples=['새벽에 어울리는 몽환적인 클린','80년대 록 발라드 기타 솔로','앰프는 그대로, 공간감만 넓게']
 let account={accounts:[],current:-1},draft,base,lastRequest='',prompt='',guitar='',pickup='',busy='',message='',ticket=0
 const visible=()=>modal.open&&modal.classList.contains('designer')
 const control=(key,text,cls='',disabled=false)=>button('ai'+key,text,text,cls,disabled)
 const link=()=>control('Usage','사용량 관리','ai-link')
 const input=(id,label,placeholder,v)=>`<label>${label}<input id="${id}" maxlength="80" placeholder="${placeholder}" value="${esc(v)}"></label>`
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
   <div class="ai-effects">${effects.length?effects.map(s=>'<span>'+esc(s)+'</span>').join(''):'이펙트 꺼짐'}</div>
  </div>`
 }
 function draw(){
  const active=account.connected??account.enabled,readyAI=account.enabled,locked=!!busy
  const connection=`<div class="ai-account">
   ${account.accounts.length?`<select aria-label="ChatGPT 계정" ${locked?'disabled':''}><option value="-1">다른 계정 추가</option>${account.accounts.map((a,i)=>`<option value="${i}" ${account.current===i?'selected':''}>${esc(a)}</option>`).join('')}</select>`:'<b>ChatGPT</b>'}
   ${readyAI?'<span class="ai-plan">ChatGPT 플랜 사용 중</span>':''}
   ${link()}${active?control('Logout','로그아웃','ai-link',locked):''}
  </div>`
  const body=`${connection}
   ${account.welcome?`<div class="ai-welcome">이제 톤을 만들 때 ChatGPT 플랜 사용량 또는 크레딧을 사용합니다. ChatGPT 설정에서 한도를 관리할 수 있어요.${control('Welcome','확인','primary',locked)}</div>`:''}
   <div class="ai-columns">
    <section>
     <label for="ai-prompt">${draft?'어떤 부분을 바꿀까요?':'어떤 소리를 찾고 있나요?'}</label>
     <textarea id="ai-prompt" maxlength="800" placeholder="${draft?'고음은 조금 줄이고 딜레이만 더 길게':'곡 이름과 구간, 분위기나 연주 스타일을 설명해 주세요.'}">${esc(prompt)}</textarea>
     <div class="ai-inputs">${input('ai-guitar','기타','예: Stratocaster',guitar)}${input('ai-pickup','픽업','예: 넥 싱글 코일',pickup)}</div>
     ${draft?`<div class="ai-last">최근 요청 · ${esc(lastRequest)}</div>`:`<div class="ai-examples">${examples.map((s,i)=>control('Example'+i,s,'',locked)).join('')}</div>`}
    </section>
    <section>${preview(draft?.p||base)}
    ${draft?`<p class="ai-reason">${esc(draft.reason)}</p>`:'<p>현재 톤을 바탕으로 제안해요. 적용을 누르기 전까지 앰프 설정은 유지됩니다.</p>'}</section>
   </div>
   <div role="status" class="ai-message">${esc(message||account.warning||'')}${message&&readyAI?control('Login','다시 로그인','ai-link',locked):''}</div>
   <div class="ai-bottom">
    <small>${readyAI?'입력 내용과 톤 설정을 OpenAI로 보냅니다.':'지원되는 ChatGPT 플랜과 사용 권한이 필요합니다.'}</small>
    ${locked?`<span class="ai-wait">${busy}</span>${control('Cancel','취소','',!['로그인 중','톤 만드는 중'].includes(busy))}`:
     !readyAI?control('Login','Continue with ChatGPT','ai-login'):
     (draft?control('Reset','처음부터'):'')+control('Generate',draft?'다시 만들기':'톤 만들기',draft?'':'primary',!prompt.trim()||account.welcome)+
     (draft?control('Apply','적용','primary',account.welcome||sameTone(draft.p,tone)):'')}
   </div>`
  show('AI Tone Designer',body,'designer')
  const el=$('#ai-prompt')
  for(const field of modal.querySelectorAll('input,textarea')){
   field.disabled=locked
   field.oninput=()=>{
    prompt=el.value;guitar=$('#ai-guitar').value;pickup=$('#ai-pickup').value
    const generate=$('[data-act=aiGenerate]')
    if(generate)generate.disabled=!prompt.trim()||account.welcome
   }
  }
  el.onkeydown=e=>{
   if(e.metaKey&&e.key==='Enter'&&!e.isComposing){e.preventDefault();$('[data-act=aiGenerate]')?.click()}
  }
  const picker=modal.querySelector('select')
  if(picker)picker.onchange=()=>action('Select',Number(picker.value))
  if(!locked&&!account.welcome)el.focus({preventScroll:true})
 }
 function reset(){
  draft=null;lastRequest='';prompt='';message='';base=copy(tone)
 }
 function cancel(){
  ticket++
  if(['톤 만드는 중','로그인 중'].includes(busy))native('aiCancel').catch(()=>{})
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
  if(key==='Generate'&&(!account.enabled||!prompt.trim()||account.welcome))return
  const id=++ticket
  message=''
  busy=({Login:'로그인 중',Generate:'톤 만드는 중',Logout:'로그아웃 중'})[key]||'계정 확인 중'
  draw()
  try{
   if(key==='Generate'){
    const source=draft?.p||base
    const input=json({request:prompt.trim(),guitar,pickup,previousRequest:lastRequest,base:describeTone(source),catalog:designerCatalog()})
    const raw=await native('aiGenerate',{index,input})
    if(id!==ticket||!visible())return
    draft=decodeDesign(raw,source);lastRequest=prompt.trim();prompt=''
   }else{
    const updated=await native('ai'+key,{index})
    if(id!==ticket||!visible())return
    if(key==='Logout'||(account.current!==-1&&updated.current!==account.current)){reset();guitar='';pickup=''}
    account=updated
    if(key==='Login'&&!account.enabled)message='로그인했지만 ChatGPT 플랜 사용 권한이 없습니다.'
   }
  }catch(e){if(id===ticket)message=e.message||String(e)}
  finally{if(id===ticket){busy='';if(visible())draw()}}
 }
 for(const key of ['Generate','Apply','Login','Logout','Usage','Cancel','Reset','Welcome','Example0','Example1','Example2']){
  actions['ai'+key]=()=>action(key)
 }
 return ()=>{
  if(!base||json(base)!==json(tone))reset()
  return action('Status')
 }
})()
actions.designer=designer
