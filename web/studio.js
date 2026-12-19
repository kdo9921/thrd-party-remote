'use strict'
const $=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)]
const native=(action,params={})=>window.webkit.messageHandlers.studio.postMessage({action,...params})
const copy=o=>JSON.parse(JSON.stringify(o)),json=JSON.stringify
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const svg=(body,size=18,box='0 0 24 24')=>'<svg viewBox="'+box+'" width="'+size+'" height="'+size+'" stroke="currentColor" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" aria-hidden="true">'+body+'</svg>'
const icon=(key,n)=>svg(icons[key],n)
const button=(act,label,content,cls='',disabled=false)=>`<button data-act="${act}" title="${label}" aria-label="${label}" class="${cls}" ${disabled?'disabled':''}>${content}</button>`
const ib=(act,label,name,cls='',disabled=false)=>button(act,label,icon(name),cls,disabled)
const pages=['GATE','COMP','AMP','CAB','MOD','ECHO','REVERB']
const marks=[
 '<path d="M2 12h4m20 0h4M9 5v14M23 5v14M12 12l2-3 3 7 2-6 1 2"/>',
 '<rect x="8" y="2" width="16" height="20" rx="2"/><circle cx="13" cy="7" r="1.4"/><circle cx="19" cy="7" r="1.4"/><rect x="11" y="13" width="10" height="6" rx="1"/>',
 '<rect x="2" y="5" width="28" height="16" rx="2"/><path d="M10 5V3h12v2M3 14h26M6 17.5h1m5 0h.2m3 0h.2m3 0h.2m3 0h.2m4 0h.2M12 10h8"/>',
 '<rect x="5" y="2" width="22" height="20" rx="2"/>'+[8,16].map(y=>[11,21].map(x=>`<circle cx="${x}" cy="${y}" r="2.7"/>`).join('')).join(''),
 '<path d="M2 12q3.5-15 7 0t7 0 7 0 7 0M2 17q3.5-15 7 0t7 0 7 0 7 0" />',
 '<path d="M3 10v5m4-11v16m4-13v11m5-10v9m4-12v14m5-10v7m4-5v3"/>',
 '<path d="M2 13h3l3-9 4 16 3-13 3 11 3-9 3 7 2-6 1 3h3"/>'
]
let factory=[],local=[],tone,origin,undo=[],redo=[],screen=2,side=0,other,port=false,ready=false,connecting=false,working=false,timer,drag,readback,warning="",retryTimer,checking=false,epoch=0
const group=i=>tone.data.tone[groups[i]],amp=()=>model(tone),cab=()=>group(3).SpkSimType
const dirty=()=>json(tone)!==json(origin)
const pending=()=>dirty()||!!other&&json(other)!==json(origin)&&!local.concat(factory,artist,sheet,memory).some(p=>json(p)===json(other))
const highlight=()=>native('dirty',{value:pending()})
const title=i=>i===2?amp().channel:i===3?cabs[cab()][0]:effects[i][group(i)['@asset']][0]
const enabled=i=>i===2||i===3&&cab()!==16||group(i)['@enabled']
function toast(msg,bad=false){
 clearTimeout(timer);$('#notice').textContent=msg;$('#notice').className=bad?'show error':'show'
 timer=setTimeout(()=>$('#notice').className='',bad?6500:2600)
}
const error=e=>toast(e?.message||String(e),true)
function connection(){
 const state=ready?'found':warning?'fault':connecting?'waiting':'offline'
 const label=ready?'연결됨':warning?(port?'다시 연결 중':readback?'연결 끊김':'연결 안 됨'):connecting?'연결 중':'연결 안 됨'
 return button('usb',label,icon('Usb',16)+'<span>'+(port?'THR30II':'USB')+'</span><i></i>'+label,state)
}
function header(){
 $('header').innerHTML=`<div class="brand"><strong>THR</strong><em>'d Party</em> <span>Remote</span></div>
 <div class="rack">${ib('prev','이전 프리셋','ChevronLeft')}${button('presets','프리셋 라이브러리',icon('Library')+'<b>'+esc(tone.data.meta.name)+(dirty()?' *':'')+'</b>'+icon('ChevronDown',15),'preset')}${ib('next','다음 프리셋','ChevronRight')}</div>
 ${memoryBar()}
 <div class="tools">${ib('save','내 프리셋에 저장','Save')}${ib('export','THR Remote 파일로 내보내기','Download')}<em></em>
 ${ib('undo','실행 취소','Undo2','',!undo.length)}${ib('redo','다시 실행','Redo2','',!redo.length)}<em></em>
 <div class="compare">${button('A','A 버전','A',!side?'on':'')}${ib('copy','현재 버전을 반대쪽으로 복사','ArrowRight','direction '+(side?'flip':''))}${button('B','B 버전','B',side?'on':'')}</div>
 ${button('designer','AI Tone Designer',svg('<path d="M9 4Q9 12 1 13Q9 14 9 22Q10 14 18 13Q10 12 9 4ZM18 1v8m-4-4h8"/>',17)+'<span>AI</span>','designer-open')}</div>
 <div class="device">${connection()}</div>`
 outputs.mount($('header'))
}
function footer(){
 $('footer').innerHTML=pages.map((name,i)=>`<div class="block ${i===screen?'selected':''} ${enabled(i)?'lit':''}">
 ${button('page'+i,name,svg(marks[i],32,'0 0 32 24')+'<span>'+name+'</span><small>'+title(i)+'</small>')}
 ${i!==2&&i!==3?button('toggle'+i,name+' 켜기 / 끄기','<i></i>','lamp'):'<i></i>'}</div>`).join('')
}
function render(){
 header();footer();highlight()
 const a=amp(), s=screen
 let picker='',hero=''
 if(s===2){
  picker=`<div class="banks">${banks.map((b,i)=>button('bank'+i,b,b,a.bank===b?'active':'')).join('')}</div>
   <div class="chooser">${ib('left','이전 앰프','ChevronLeft')}${button('amps','앰프 모델 선택',a.channel+icon('ChevronDown',15))}${ib('right','다음 앰프','ChevronRight')}</div>
   <div class="reference"><small>INSPIRED BY</small>${a.ref}</div>`
  hero=amplifier(a)
 }else if(s===3){
  picker=`<div class="banks">${button('cabs','캐비닛 목록','Cabinet '+icon('ChevronDown',14))}</div><div class="chooser">${ib('left','이전 캐비닛','ChevronLeft')}${button('cabs','캐비닛 선택',title(3))}${ib('right','다음 캐비닛','ChevronRight')}</div><div class="reference"><small>REFERENCE</small>${cabs[cab()][1]}</div>`
  hero=`<section class="cabview"><div class="rig"><div class="pair">${amplifier(a,true)}${speaker(cab())}</div></div><div class="cablist">${cabButtons()}</div></section>`
 }else{
  const options=Object.keys(effects[s])
  picker=`<div class="banks">${button('toggle'+s,'이펙트 켜기 / 끄기',icon('Power',15)+(enabled(s)?'Enabled':'Bypass'),enabled(s)?'active':'')}</div><div class="chooser">${options.length>1?ib('left','이전 모델','ChevronLeft'):''}<span>${title(s)}</span>${options.length>1?ib('right','다음 모델','ChevronRight'):''}</div>`
  hero=pedal(s)+`<div class="choices">${options.length>1?options.map((id,i)=>button('fx'+i,effects[s][id][0],effects[s][id][0],group(s)['@asset']===id?'active':'')).join(''):''}</div>`
 }
 $('main').innerHTML=`<div class="picker">${picker}</div><div class="stage">${hero}</div>`
 if(s===5)updateDelay()
 if(s===6)updateReverb()
}
function screws(){return '<b class="screw"></b>'.repeat(4)}
// Decorative hardware. Only the five THR controls are interactive.
const corners='<div class="guards" aria-hidden="true">'+ '<i></i>'.repeat(4)+'</div>'
function speaker(id){
 const [name,,badge,plate]=cabs[id],n=Number(name.match(/(\d)×/)?.[1]||0)
 if(!n)return '<div class="noCab"><span>Cabinet bypass</span></div>'
 return `<div class="speaker n${n} cab${id}" aria-label="${name}">
   <div class="cloth">${'<b></b>'.repeat(n)}${badge?'<span>'+badge+'</span>':''}${plate?'<small>'+plate+'</small>':''}</div>
   ${corners}</div>`
}
function hardware(a){
 if(a.skin!=='gold')return [
   '<div class="pilot"><b></b><span>POWER</span></div>',
   '<div class="jack"><b></b><span>INPUT</span></div>'
 ]
 if(a.design==='brit800')return [
   '<div class="switches" aria-hidden="true"><div><b></b>Power</div><div><b></b>Standby</div><strong>'+a.badge+'<small>LEAD SERIES</small></strong></div>',
   '<div class="sockets" aria-hidden="true"><div>High<b></b></div><div>Low<b></b></div></div>'
 ]
 return [
   '<div class="switches" aria-hidden="true"><small>MK<br>II</small><div>Mains<b></b>On</div><div>Standby<b></b>On</div><div><em></em>Indicator</div></div>',
   '<div class="sockets" aria-hidden="true"><div><b></b><b></b></div><span>Inputs</span><div><b></b><b></b></div></div>'
 ]
}
function fascia(a){
 const badge='<div class="badge">'+a.badge+'</div>'
 if(a.skin==='ivory'||a.design==='stealth'){
   const ch=a.design==='brown'?2:3
   return '<div class="braces"></div>'+badge+'<div class="channel">CH '+ch+'</div>'
 }
 if(a.skin==='wood')return '<div class="meter">VU</div>'+badge+'<div class="meter">VU</div>'
 if(a.skin==='silver')return '<div class="eq"></div>'+badge+'<div class="eq"></div>'
 if(a.design==='subway')return '<div class="vents"></div>'+badge+'<div class="statusLeds"></div>'
 return badge
}
function amplifier(a,preview=false){
 const [power,inputs]=hardware(a)
 const style='stack '+a.skin+' '+a.design
 // CAB shows the amp's actual controls, but the whole miniature opens AMP.
 const knobs=ampKnobs.map(k=>preview?'<div class="miniDial">'+dialFace(k,group(2)[k])+'</div>':knob(k)).join('')
 const head=`<div class="handle"><i></i></div>
 <div class="head"><div class="trim"><div class="grille">${fascia(a)}</div>
 <div class="face">${screws()}${power}<div class="knobs">${knobs}</div>${inputs}</div></div>${corners}</div>
 <div class="feet"></div>`
 if(preview)return button('ampHead',a.bank+' '+a.channel+' · 앰프 열기',head,style)
 return `<section class="${style}">${head}${speaker(cab())}</section>`
}
const labels={Drive:'Gain',Mid:'Middle','@wetDry':'Mix',PreDelay:'Pre Delay',Pre:'Pre Delay',Thresh:'Threshold',Freq:'Rate'}
const norm=(k,v)=>k==='Thresh'?1+v/96:v
// The THR stores most knobs as 0…1, but the gate threshold is already in dB.
const dialScale=(k,fine)=>(k==='Thresh'?10:100)*(fine?10:1)
function dialTicks(k,v,fine){
 const scale=dialScale(k,fine)
 const lower=Math.floor(v*scale),boundary=(lower+1)/scale
 // Exact dial steps may sit just below the boundary in JS or THR Float32.
 return v===boundary||v===Math.fround(boundary)?lower+1:lower
}
function display(k,v,fine=false){
 const n=dialTicks(k,v,fine)/(fine?100:10)
 return n.toFixed(fine?2:1)+(k==='Thresh'?' dB':'')
}
function dialFace(k,value){
 return `<div class="scale" style="--deg:${norm(k,value)*280-140}deg">${Array.from({length:11},(_,i)=>`<span style="--angle:${i*28-140}deg"><b>${i}</b></span>`).join('')}<div class="wheel"><div class="cap"></div><i></i></div></div><label>${labels[k]||k}</label>`
}
function knob(k){
 const value=group(screen)[k],v=norm(k,value),label=labels[k]||k
 return `<div class="dial" data-key="${k}" role="slider" tabindex="0" aria-label="${label}" aria-valuemin="0" aria-valuemax="10" aria-valuenow="${v*10}" aria-valuetext="${display(k,value)}">${dialFace(k,value)}<output>${display(k,value)}</output></div>`
}
function cabButtons(){return cabs.map(([name],i)=>button('cab'+i,name,name+(i===cab()?icon('Check',13):''),i===cab()?'active':'')).join('')}
const modal=$('dialog')
function show(title,html,cls=''){
 $('#notice').className=''
 modal.className=cls
 modal.innerHTML='<h2>'+title+ib('close','닫기','X')+'</h2>'+html
 if(!modal.open)modal.showModal()
}
let favorites=new Set(),savingFavorites=false
// Source + name survives reordering and replacing a user preset in place.
function favoriteKey(id,p){
 const name=p.data.meta.name
 return id+':'+(id==='factory'?name.toLowerCase():name)
}
function banksOfPresets(){
 const sources=[
  ['factory','Yamaha',factory],
  ['artist','아티스트',artist],
  ['sheet','커뮤니티',sheet,sheetRows],
  ['local','사용자',local]
 ]
 const starred=[],details=[]
 for(const [id,label,list,rows] of sources){
  list.forEach((p,i)=>{
   const key=favoriteKey(id,p)
   if(!favorites.has(key))return
   starred.push(p)
   details.push({key,label,note:rows?.[i][9]})
  })
 }
 return [...sources,['starred','즐겨찾기',starred,details]]
}
const artist=artistRows.map(decodePreset),sheet=sheetRows.map(decodePreset)
let currentTab=0,memory=[],selectedSlot=-1
function memoryBar(){
 const slots=Array.from({length:5},(_,i)=>{
  const preset=memory[i],name=preset?.data.meta.name
  const selected=ready&&preset&&sameTone(tone,preset)&&(selectedSlot===i||selectedSlot<0&&tone.data.meta.name===name)
  return button('recall'+i,'USER MEMORY '+(i+1)+(name?' · '+esc(name):' 불러오기'),i+1,selected?'active':'',!ready)
 })
 return '<div class="memory"><small>USER MEMORY</small>'+slots.join('')+button('assign','현재 톤을 본체에 할당','할당','assign',!ready)+'</div>'
}
const allPresets={channel:0,family:0,query:''}
let activeFilter=allPresets,browseFilter=allPresets
const ampOrder=channels.flatMap(channel=>banks.map(bank=>amps.find(a=>a.channel===channel&&a.bank===bank)))
function presetGroups(tab,filter){
 const [id,,list,rows]=banksOfPresets()[tab]
 const terms=filter.query.trim().toLowerCase().split(/\s+/)
 const buckets=new Map(ampOrder.map(a=>[a,[]]))
 list.forEach((p,i)=>{
  const a=model(p),name=p.data.meta.name,cabinet=cabs[p.data.tone[groups[3]].SpkSimType][0]
  const detail=id==='starred'?rows[i]:null
  const note=detail?[detail.label,detail.note].filter(Boolean).join(' · '):rows?.[i][9]||''
  const key=detail?.key||favoriteKey(id,p)
  const text=[name,a.channel,a.bank,a.ref,a.badge,cabinet,note].join(' ').toLowerCase()
  if(terms.every(q=>text.includes(q)))buckets.get(a).push({p,i,name,cabinet,note,key})
 })
 const found=[...buckets].filter(([,items])=>items.length)
 const inChannel=found.filter(([a])=>!filter.channel||a.channel===channels[filter.channel-1])
 const visible=inChannel.filter(([a])=>!filter.family||a.bank===banks[filter.family-1])
 return {found,inChannel,visible}
}
const effectIndicators=[
 [0,'GATE','게이트'],[1,'COMP','컴프레서'],[4,'MOD','모듈레이션'],[5,'DLY','딜레이'],[6,'REV','리버브']
]
function presetEffects(p){
 const states=effectIndicators.map(([i,label,name])=>{
  const on=p.data.tone[groups[i]]['@enabled']
  return {label,on,title:name+(on?' 켜짐':' 꺼짐')}
 })
 const html=states.map(({label,on,title})=>`<i class="${on?'on':''}" title="${title}">${label}</i>`).join('')
 return {html:'<em class="effectStatus">'+html+'</em>',summary:states.map(s=>s.title).join(', ')}
}
function library(tab=currentTab){
 const sections=banksOfPresets()
 browseFilter=tab===currentTab?activeFilter:allPresets
 show('프리셋',`<div class="tabs">${sections.map(([source,label,list],i)=>button('tab'+i,label,(source==='starred'?icon('Star',15):'')+label+'<small>'+list.length+'</small>',i===tab?'active':'')).join('')}</div>
 <div class="search">${icon('Search')}<input type="search" placeholder="이름, 앰프 또는 캐비닛 검색">${button('open','파일 열기',icon('FolderOpen')+'파일 열기')}</div>
 <div class="catalog"><nav class="channels" aria-label="앰프 종류"></nav><section><nav class="families" aria-label="앰프 계열"></nav><div class="list"></div></section></div>`,'library')
 const [id]=sections[tab]
 const isStarred=id==='starred'
 const empty=isStarred?'다른 탭에서 프리셋 옆의 별을 눌러 추가하세요.':'디스켓 버튼으로 현재 톤을 저장하면 여기에 표시됩니다.'
 const input=$('.search input')
 input.value=browseFilter.query
 function choices(type,labels,groups,key){
  return ['전체',...labels].map((label,i)=>{
   const count=groups.reduce((sum,[a,items])=>sum+(!i||a[key]===label?items.length:0),0)
   const active=i===browseFilter[type]
   return button(type+i,label+' '+count+'개',label+'<small>'+count+'</small>',active?'active':'',!count&&!active&&i!==0)
  }).join('')
 }
 function filter(change){
  browseFilter={...browseFilter,...change}
  const {found,inChannel,visible}=presetGroups(tab,browseFilter)
  $('.channels').innerHTML=choices('channel',channels,found,'channel')
  $('.families').innerHTML=choices('family',banks,inChannel,'bank')
  $('.list').innerHTML=visible.map(([a,items])=>{
   const heading=`<h3>${a.channel}${icon('ChevronRight',12)}<strong>${a.bank}</strong><small>${items.length}</small></h3>`
   const buttons=items.map(({p,i,name,cabinet,note,key})=>{
    const on=favorites.has(key)
    const label=esc(name)+' 즐겨찾기 '+(on?'해제':'추가')
    const star=`<button class="star" data-key="${esc(key)}" aria-pressed="${on}" aria-label="${label}" title="${label}">${icon('Star',17)}</button>`
    const fx=presetEffects(p)
    const preset=button(id+i,esc(name)+' · '+a.channel+' · '+a.bank+' · '+cabinet+' · '+fx.summary,
     '<b>'+esc(name)+'</b>'+(note?'<span>'+esc(note)+'</span>':'')+'<small>'+cabinet+'</small>'+fx.html,'pick'+(json(p)===json(origin)?' active':''))
    return '<div class="presetRow">'+preset+star+'</div>'
   }).join('')
   return '<section>'+heading+buttons+'</section>'
  }).join('')||'<p>'+(banksOfPresets()[tab][2].length?'검색 결과가 없습니다.':empty)+'</p>'
  $('.list').scrollTop=0
 }
 const listEl=$('.list')
 listEl.onclick=async e=>{
  const star=e.target.closest('.star')
  if(!star)return
  e.stopPropagation()
  if(savingFavorites)return
  const next=new Set(favorites),key=star.dataset.key
  if(next.has(key))next.delete(key)
  else next.add(key)
  savingFavorites=true
  try{
   await native('favorites',{keys:[...next]})
   favorites=next
   if(!listEl.isConnected)return
   const count=banksOfPresets().at(-1)[2].length
   $('.tabs button:last-child small').textContent=count
   const scroll=listEl.scrollTop,refocus=document.activeElement===star
   if(isStarred&&!presetGroups(tab,browseFilter).visible.length){
    browseFilter=allPresets;input.value=''
   }
   filter({})
   listEl.scrollTop=scroll
   if(refocus)(all('.star').find(b=>b.dataset.key===key)||input).focus({preventScroll:true})
  }catch(e){error(e)}
  finally{savingFavorites=false}
 }
 for(const type of ['channel','family']){
  const nav=$(type==='channel'?'.channels':'.families')
  nav.onclick=e=>{
   const btn=e.target.closest('button')
   if(!btn||btn.disabled)return
   e.stopPropagation()
   const index=Number(btn.dataset.act.slice(type.length))
   filter(type==='channel'?{channel:index,family:0}:{family:index})
   nav.querySelector('.active').focus({preventScroll:true})
  }
 }
 input.oninput=()=>filter({query:input.value})
 filter({});input.focus()
 if(tab===currentTab)$('.list .active')?.scrollIntoView({block:'nearest'})
}
function memoryAction(fn){
 if(!ready)return error('본체를 연결하고 다시 시도하세요.')
 epoch++
 return run(async()=>{
  try{await fn()}
  catch(e){interrupted(e);error(e)}
 })
}
function recall(slot){
 return memoryAction(async()=>{
  readback=await native('recall',{slot})
  const p=fromDevice(readback)
  memory[slot]=p
  selectedSlot=slot
  loadPreset(p)
 })
}
function assignment(){
 return memoryAction(async()=>{
  memory=(await native('memories')).map(fromDevice)
  header()
  show('본체에 할당',`<label>저장할 톤 이름<input maxlength="63" value="${esc(tone.data.meta.name)}"></label>
    <p>USER MEMORY</p><div class="list">${memory.map((p,i)=>{
     const n=esc(p.data.meta.name),a=model(p)
     return button('slot'+i,(i+1)+'번 · '+n,'<strong>'+(i+1)+'</strong><b>'+n+'</b><small>'+a.bank+' '+a.channel+'</small>')
    }).join('')}</div>`,'slots')
 })
}
function chooseSlot(slot){
 if(!ready||!memory[slot]){
  modal.close()
  return error('메모리를 다시 읽은 뒤 할당하세요.')
 }
 const name=$('dialog input').value.trim()
 if(!name||new TextEncoder().encode(name).length>63){
  $('dialog p').textContent='이름은 1~63바이트까지 입력할 수 있습니다.'
  $('dialog input').focus()
  return
 }
 const backup=memory[slot]
 const target=fields(tone)
 confirmBox(`본체 <b>${slot+1}번</b>의 “${esc(backup.data.meta.name)}”을<br>“${esc(name)}”으로 바꿀까요?<br><small>기존 톤은 Mac에 .thrl6p 파일로 백업합니다.</small>`,'덮어쓰기',()=>memoryAction(async()=>{
  await native('assign',{slot,name,target,backup:json(backup),confirmed:true})
  const saved=copy(tone)
  saved.data.meta.name=name
  memory[slot]=saved
  selectedSlot=slot
  tone=copy(saved);origin=copy(saved)
  render()
  toast('본체 '+(slot+1)+'번에 저장했습니다.')
 }))
}
let continuation
function confirmBox(msg,label,fn){
 continuation=fn
 show(label,'<p>'+msg+'</p><div class="actions">'+button('close','취소','취소')+button('continue',label,label,'primary')+'</div>')
}
function loadPreset(p){
 origin=copy(p);tone=copy(p);undo=[];redo=[];other=null;side=0
 render()
}
function selectPreset(p,tab=currentTab,filter=allPresets){
 modal.close()
 currentTab=tab;activeFilter=filter;selectedSlot=-1
 loadPreset(p)
 return send()
}
function remember(p){undo.push(p);if(undo.length>100)undo.shift();redo=[]}
const applying=$('#applying')
function showProgress(){applying.classList.add('show')}
applying.onpointerdown=e=>{if(e.button===0)showProgress()}
async function run(fn){
 if(working)return
 const controls=all('header,main,footer'),focus=document.activeElement
 working=true
 document.body.classList.add('busy')
 for(const el of controls)el.inert=true
 // Keep the input lock invisible until a second action is attempted.
 try{await fn()}finally{
  applying.classList.remove('show')
  document.body.classList.remove('busy')
  for(const el of controls)el.inert=false
  working=false
  if(focus?.isConnected&&focus!==document.body)focus.focus({preventScroll:true})
 }
}
function send(followAmp=false){
 if(!ready)return
 epoch++
 return run(async()=>{
   try{
    const target=fields(tone)
    // THR changes these together with the amp. Preserve the user's amp
    // controls, but follow the actual cabinet and gate on direct edits.
    const linked=[0,3].flatMap(i=>keys(i,group(i)['@asset']).map(k=>[i,k]))
    if(followAmp)for(const [i,k] of linked)delete target[liveKey(i,k)]
    readback=await native('adjust',{target})
    if(followAmp){
     const actual=fromDevice(readback).data.tone
     for(const [i,k] of linked)group(i)[k]=actual[groups[i]][k]
     render()
    }
   }catch(e){
    interrupted(e)
   }
 })
}
function changed(old,full=true){
 if(json(old)===json(tone))return
 remember(old)
 if(full)render();else {header();highlight()}
 return send(model(old)!==amp())
}
function change(fn){const old=copy(tone);fn();return changed(old)}
function chooseFX(n){
 const id=Object.keys(effects[screen])[n],before=group(screen)
 if(id===before['@asset'])return
 const after={'@asset':id}
 for(const k of keys(screen,id))after[k]=before[k]??(k==='Feedback'?.2:.5)
 tone.data.tone[groups[screen]]=after
}
function retry(delay=900){
 clearTimeout(retryTimer)
 retryTimer=setTimeout(poll,delay)
}
function interrupted(e){
 ready=false
 memory=[];selectedSlot=-1
 warning=String(e?.message||e||'연결을 확인하고 있습니다.')
 header()
 retry()
}
function sameTone(a,b){
 const x=fields(a),y=fields(b)
 return Object.keys(x).length===Object.keys(y).length&&Object.entries(x).every(([k,v])=>
   typeof v==='number'?Math.abs(v-y[k])<0.0001:v===y[k])
}
async function read(automatic=false){
 if(connecting||working)return
 if(!automatic)modal.close()
 const ticket=++epoch
 connecting=true;ready=false;header()
 try{
  const raw=await native('read'),p=fromDevice(raw)
  if(ticket!==epoch)return
  if(automatic&&(drag||modal.open||working)){retry();return}
  port=ready=true;warning=''
  // Reconcile from the amp. Never send a pending edit on reconnect.
  if(automatic&&(readback||pending()||other||undo.length||redo.length)){
   if(!sameTone(tone,p)||readback&&raw.name!==readback.name){
    selectedSlot=-1
    remember(tone)
    tone=p
    render()
   }
  }else loadPreset(p)
  const firstRead=!readback||!memory.length
  readback=raw
  // Slot names are optional. Losing a preview must not block live editing.
  if(firstRead)try{
   const slots=(await native('memories')).map(fromDevice)
   if(ticket===epoch)memory=slots
  }catch{if(ticket===epoch)memory=[]}
  $('#notice').className=''
 }catch(e){
  interrupted(e)
 }finally{
  connecting=false;header()
  if(ready)outputs.refresh()
 }
}
const actions={
 close:()=>modal.close(),continue:()=>{modal.close();return continuation()},
 presets:library,assign:assignment,ampHead:()=>dispatch('page2'),
 open:async()=>{modal.close();const text=await native('open');if(text)return selectPreset(validate(JSON.parse(text)))},
 export:async()=>{if(await native('export',{name:tone.data.meta.name,data:json(tone,null,2)}))toast('THR Remote 프리셋 파일로 내보냈습니다.')},
 save:()=>{
   show('내 프리셋에 저장','<input maxlength="63" value="'+esc(tone.data.meta.name)+'"><p>이 Mac에 복사본을 저장합니다. 기기의 사용자 메모리는 유지됩니다.</p><div class="actions">'+button('close','취소','취소')+button('store','저장','저장','primary')+'</div>')
   $('input').select()
   $('input').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)dispatch('store')}
 },
 store:async()=>{
   const name=$('input').value.trim()
   if(!name||new TextEncoder().encode(name).length>63){$('dialog p').textContent='이름은 1~63바이트까지 입력할 수 있습니다.';return}
   const next=copy(tone);next.data.meta.name=name
   const save=async()=>{
     const list=[next,...local.filter(p=>p.data.meta.name!==name)]
     await native('save',{data:json(list)})
     local=list;currentTab=3;activeFilter=allPresets;tone=next;origin=copy(next);undo=[];redo=[];
     toast('내 프리셋에 저장했습니다.');render()
   }
   modal.close()
   if(local.some(p=>p.data.meta.name===name))confirmBox('Mac에 저장한 같은 이름의 프리셋을 교체할까요?','덮어쓰기',save)
   else return save()
 },
 prev:()=>step(-1),next:()=>step(1),
 undo:()=>{if(undo.length){redo.push(tone);tone=undo.pop();render();return send()}},
 redo:()=>{if(redo.length){undo.push(tone);tone=redo.pop();render();return send()}},
 copy:()=>{other=copy(tone);highlight();toast(side?'B → A 복사 완료':'A → B 복사 완료')},
 A:()=>swap(0),B:()=>swap(1),
 left:()=>cycle(-1),right:()=>cycle(1),
 amps:()=>show('Amp models',`<div class="models">${banks.map((b,j)=>'<section><h4>'+b+'</h4>'+amps.slice(j*8,j*8+8).map(a=>button('model'+a.index,a.channel,'<b>'+a.channel+'</b><small>'+a.badge+'</small>',a===amp()?'active':'')).join('')+'</section>').join('')}</div>`,'wide'),
 cabs:()=>show('Cabinet','<div class="cablist">'+cabButtons()+'</div>'),
 usb:()=>show('THR30II Wireless','<p>'+esc(ready?'연결됨 · 편집한 설정이 바로 반영됩니다.':warning||'THR30II를 USB로 연결하고 전원을 켜세요.')+'</p><div class="actions">'+button('read','현재 톤 읽기','현재 톤 읽기','primary')+'</div>'),
 read:()=>{if(pending())confirmBox('저장하지 않은 A/B 편집을 버리고 현재 앰프 설정을 읽을까요?','기기 읽기',read);else return read()}
}
function swap(n){
 if(n===side)return
 const old=tone;tone=other||copy(origin);other=old;side=n;undo=[];redo=[];render();return send()
}
function step(d){
 const list=presetGroups(currentTab,activeFilter).visible.flatMap(([,items])=>items.map(item=>item.p))
 if(!list.length)return
 const i=list.findIndex(p=>json(p)===json(origin))
 return selectPreset(list[i<0?(d>0?0:list.length-1):(i+d+list.length)%list.length],currentTab,activeFilter)
}
function cycle(d){
 if(screen===2)return dispatch('model'+((amp().index&~7)+((amp().index+d+8)%8)))
 if(screen===3)return dispatch('cab'+((cab()+d+17)%17))
 const ids=Object.keys(effects[screen]);return dispatch('fx'+((ids.indexOf(group(screen)['@asset'])+d+ids.length)%ids.length))
}
async function dispatch(action){
 if(working||drag)return
 try{
  if(action.startsWith('page'))$('#notice').className=''
  if(Object.hasOwn(actions,action))return await actions[action]()
  const [,type,index]=action.match(/^(\D+)(\d+)$/),n=Number(index)
  if(type==='tab')return library(n)
  if(type==='slot')return chooseSlot(n)
  modal.close()
  const tab=banksOfPresets().findIndex(([id])=>id===type)
  if(tab>=0)return await selectPreset(banksOfPresets()[tab][2][n],tab,browseFilter)
  switch(type){
   case 'page':screen=n;render();break
   case 'recall':return await recall(n)
   case 'bank':case 'model':await change(()=>group(2)['@asset']=amps[type==='bank'?n*8+amp().index%8:n].id);break
   case 'cab':await change(()=>group(3).SpkSimType=n);break
   case 'fx':await change(()=>chooseFX(n));break
   case 'toggle':await change(()=>group(n)['@enabled']=!enabled(n));break
  }
 }catch(e){error(e)}
}
document.onclick=e=>{
 const btn=e.target.closest('button')
 if(btn&&!btn.disabled)dispatch(btn.dataset.act)
 if(e.target===modal){
  const r=modal.getBoundingClientRect()
  if(e.clientX<r.x||e.clientX>r.right||e.clientY<r.y||e.clientY>r.bottom)modal.close()
 }
}
function updateReadout(d,fine){
 const k=d.dataset.key,text=display(k,group(screen)[k],fine)
 d.setAttribute('aria-valuetext',text)
 d.querySelector('output').textContent=text
 if(screen===5&&k==='Time')updateDelay(fine)
 if(screen===6&&k==='Decay')updateReverb(fine)
}
function setKnob(d,value,fine=false){
 const k=d.dataset.key,v=norm(k,value)
 group(screen)[k]=value
 d.querySelector('.scale').style.setProperty('--deg',v*280-140+'deg')
 d.setAttribute('aria-valuenow',v*10)
 updateReadout(d,fine)
}
function turnKnob(d,steps,fine){
 const k=d.dataset.key,scale=dialScale(k,fine)
 const ticks=dialTicks(k,group(screen)[k],fine)+steps
 const value=k==='Thresh'?Math.max(-96,Math.min(0,ticks/scale)):Math.max(0,Math.min(1,ticks/scale))
 setKnob(d,value,fine)
}
document.onpointerdown=e=>{
 const d=e.target.closest('.dial')
 if(!d||working||drag||e.button!==0)return
 drag={d,old:copy(tone),travel:0,x:e.clientX,y:e.clientY,id:e.pointerId}
 updateReadout(d,e.shiftKey)
 d.setPointerCapture(e.pointerId);d.classList.add('turn')
}
document.onpointermove=e=>{
 if(!drag||e.pointerId!==drag.id)return
 // Accumulate only new motion so changing Shift mid-drag never rescales the whole gesture.
 drag.travel+=drag.y-e.clientY+(e.clientX-drag.x)*.5
 drag.x=e.clientX;drag.y=e.clientY
 const pixels=drag.d.dataset.key==='Thresh'?1:2
 const steps=Math.trunc(drag.travel/pixels)
 if(!steps)return
 drag.travel-=steps*pixels
 turnKnob(drag.d,steps,e.shiftKey)
}
function release(e){
 if(!drag||e.pointerId!==drag.id)return
 const {d,old}=drag;drag=null;d.classList.remove('turn');changed(old,false)
}
document.onpointerup=document.onpointercancel=document.onlostpointercapture=release
document.ondblclick=e=>{
 const d=e.target.closest('.dial')
 if(!d||working)return
 const old=copy(tone),k=d.dataset.key
 setKnob(d,origin.data.tone[groups[screen]][k]??.5);changed(old,false)
}
function showPrecision(fine){
 for(const d of all('.dial'))updateReadout(d,fine)
}
document.onkeyup=e=>{if(e.key==='Shift')showPrecision(false)}
window.addEventListener('blur',()=>showPrecision(false))
document.onkeydown=e=>{
 if(e.key==='Shift'&&!e.repeat&&!modal.open)showPrecision(true)
 if(working){
  if(['Tab','Enter',' '].includes(e.key)||e.key.startsWith('Arrow')||
     (e.metaKey&&['s','z','o'].includes(e.key.toLowerCase()))){
   e.preventDefault()
   if(e.key!=='Tab')showProgress()
  }
  return
 }
 if(modal.open||drag)return
 if(e.metaKey&&['s','z','o'].includes(e.key.toLowerCase())){
  e.preventDefault();dispatch(e.key.toLowerCase()==='z'?e.shiftKey?'redo':'undo':e.key.toLowerCase()==='o'?'open':'save');return
 }
 const d=e.target.closest('.dial')
 if(d&&e.key.startsWith('Arrow')){
  e.preventDefault()
  const old=copy(tone)
  turnKnob(d,/Right|Up/.test(e.key)?1:-1,e.shiftKey)
  changed(old,false)
 }
}
async function poll(){
 if(working||checking||connecting||drag)return
 const ticket=epoch
 checking=true
 try{
  const state=await native('status')
  if(ticket!==epoch||working||connecting)return
  const was=port
  port=state!=='offline'
  if(!port){
   if(was||ready||!warning)interrupted(was||ready?'USB 연결이 끊어졌습니다.':'THR30II를 USB로 연결하세요.')
   return
  }
  if(ready&&state!=='ready'){
   interrupted('앰프의 현재 설정을 다시 확인합니다.')
   return
  }
  if(ready)outputs.refresh()
  else if(!modal.open&&!drag)await read(true)
 }catch(e){if(ticket===epoch)interrupted(e)}
 finally{checking=false}
}
async function start(){
 const data=await native('init')
 for(const text of data.factory){try{factory.push(validate(JSON.parse(text)))}catch(e){console.warn(e)}}
 const installed=new Set(factory.map(p=>p.data.meta.name.toLowerCase()))
 for(const row of fallbackRows)if(!installed.has(row[0].toLowerCase()))factory.push(decodePreset(row))
 local=JSON.parse(data.local).map(validate)
 favorites=new Set(data.favorites||[])
 if(local.length)currentTab=3
 loadPreset(local[0]||factory.find(p=>p.data.meta.name==='Plexity')||factory[0]||starter())
 await poll()
 setInterval(poll,2000)
}
function starter(){
 const p={name:'Plexi','Amp':'THR10_Lead',FX2:'Phaser',FX3:'TapeEcho',FX4:'StandardSpring'}
 groups.forEach((_,i)=>keys(i,asset(i,p)).forEach(k=>p[liveKey(i,k)]=k==='Thresh'?-38:k==='@enabled'||k==='SpkSimType'?0:.5))
 return fromDevice(p)
}
start().catch(e=>{loadPreset(starter());error(e)})
