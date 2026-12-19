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
let factory=[],local=[],tone,origin,undo=[],redo=[],screen=2,side=0,other,port=false,ready=false,connecting=false,live=false,working=false,timer,drag,readback
const group=i=>tone.data.tone[groups[i]],amp=()=>model(tone),cab=()=>group(3).SpkSimType
const dirty=()=>json(tone)!==json(origin)
const pending=()=>dirty()||!!other&&json(other)!==json(origin)&&!local.concat(factory).some(p=>json(p)===json(other))
const highlight=()=>native('dirty',{value:pending()})
const title=i=>i===2?amp().channel:i===3?cabs[cab()][0]:effects[i][group(i)['@asset']][0]
const enabled=i=>i===2||i===3&&cab()!==16||group(i)['@enabled']
function toast(msg,bad=false){
 clearTimeout(timer);$('#notice').textContent=msg;$('#notice').className=bad?'show error':'show'
 timer=setTimeout(()=>$('#notice').className='',bad?6500:2600)
}
const error=e=>toast(e?.message||String(e),true)
function header(){
 $('header').innerHTML=`<div class="brand"><strong>THR</strong><span>REMOTE</span></div>
 <div class="rack">${ib('prev','이전 프리셋','ChevronLeft')}${button('presets','프리셋 라이브러리',icon('Library')+'<b>'+esc(tone.data.meta.name)+(dirty()?' *':'')+'</b>'+icon('ChevronDown',15),'preset')}${ib('next','다음 프리셋','ChevronRight')}</div>
 <div class="tools">${ib('save','내 프리셋에 저장','Save')}${ib('export','THR Remote 파일로 내보내기','Download')}<em></em>
 ${ib('undo','실행 취소','Undo2','',!undo.length)}${ib('redo','다시 실행','Redo2','',!redo.length)}<em></em>
 <div class="compare">${button('A','A 버전','A',!side?'on':'')}${ib('copy','현재 버전을 반대쪽으로 복사','ArrowRight','direction '+(side?'flip':''))}${button('B','B 버전','B',side?'on':'')}</div></div>
 <div class="device">${button('usb','THR30II에서 현재 톤 읽기',icon('Usb',16)+'<span>'+(connecting?'연결 중':ready?'THR30II':port?'다시 연결':'USB')+'</span>',ready?'found':'')}${button('live','실시간 기기 제어', '<i></i>LIVE',live?'active':'')}</div>`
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
  hero=`<section class="cabview">${speaker(cab())}<div class="cablist">${cabButtons()}</div></section>`
 }else{
  const options=Object.keys(effects[s])
  picker=`<div class="banks">${button('toggle'+s,'이펙트 켜기 / 끄기',icon('Power',15)+(enabled(s)?'Enabled':'Bypass'),enabled(s)?'active':'')}</div><div class="chooser">${options.length>1?ib('left','이전 모델','ChevronLeft'):''}${title(s)}${options.length>1?ib('right','다음 모델','ChevronRight'):''}</div><div class="reference"><small>EFFECT</small>${pages[s]}</div>`
  hero=`<article class="fx fx${s} ${enabled(s)?'lit':''}">${screws()}<div class="fxname">${title(s)}</div><div class="knobs">${effects[s][group(s)['@asset']].slice(1).map(knob).join('')}</div><div class="switchrow"><i></i>${button('toggle'+s,'풋스위치','<b></b>','foot')}</div></article><div class="choices">${options.length>1?options.map((id,i)=>button('fx'+i,effects[s][id][0],effects[s][id][0],group(s)['@asset']===id?'active':'')).join(''):''}</div>`
 }
 $('main').innerHTML=`<div class="picker">${picker}</div><div class="stage">${hero}</div>`
}
function screws(){return '<b class="screw"></b>'.repeat(4)}
function speaker(id){
 const n=Number(cabs[id][0].match(/(\d)×/)?.[1]||0)
 return `<div class="speaker n${n} cab${id}"><div class="cloth">${'<b></b>'.repeat(n)}<span>${n?cabs[id][1]:'BYPASS'}</span></div></div>`
}
function amplifier(a){
 return `<section class="stack ${a.skin}"><div class="handle"><i></i></div>
 <div class="head"><div class="trim"><div class="grille"><div class="badge">${a.badge}</div><span class="serial">${a.bank} &nbsp; • &nbsp; ${a.channel}</span></div>
 <div class="face">${screws()}<div class="pilot"><b></b><span>POWER</span></div><div class="knobs">${ampKnobs.map(knob).join('')}</div><div class="jack"><b></b><span>INPUT</span></div></div></div></div>
 <div class="feet"></div>${speaker(cab())}</section>`
}
const labels={Drive:'Gain',Mid:'Middle','@wetDry':'Mix',PreDelay:'Pre Delay',Pre:'Pre Delay',Thresh:'Threshold',Freq:'Rate'}
const norm=(k,v)=>k==='Thresh'?1+v/96:v
const display=(k,v)=>k==='Thresh'?v.toFixed(1)+' dB':(10*v).toFixed(2)
function knob(k){
 const value=group(screen)[k],v=norm(k,value),label=labels[k]||k
 return `<div class="dial" data-key="${k}" role="slider" tabindex="0" aria-label="${label}" aria-valuemin="0" aria-valuemax="10" aria-valuenow="${v*10}" aria-valuetext="${display(k,value)}" style="--deg:${v*280-140}deg"><div class="scale">${Array.from({length:11},(_,i)=>`<span style="--angle:${i*28-140}deg"><b>${i}</b></span>`).join('')}<div class="wheel"><div class="cap"></div><i></i></div></div><label>${label}</label><output>${display(k,value)}</output></div>`
}
function cabButtons(){return cabs.map(([name],i)=>button('cab'+i,name,name+(i===cab()?icon('Check',13):''),i===cab()?'active':'')).join('')}
const modal=$('dialog')
function show(title,html,cls=''){
 $('#notice').className=''
 modal.className=cls
 modal.innerHTML='<h2>'+title+ib('close','닫기','X')+'</h2>'+html
 if(!modal.open)modal.showModal()
}
function library(){
 show('프리셋',`<div class="search">${icon('Search')}<input type="search" placeholder="이름 또는 앰프 검색">${button('open','파일 열기',icon('FolderOpen')+'파일 열기')}</div><div class="list"></div>`,'library')
 const filter=()=>{
  let q=$('input').value.toLowerCase()
  $('.list').innerHTML=[['내 프리셋',local],['THR Factory',factory]].map(([name,list],k)=>{
   let items=list.map((p,i)=>{
    let a=model(p),n=p.data.meta.name
    return (n+' '+a.bank+' '+a.channel+' '+a.ref).toLowerCase().includes(q)?button((k?'factory':'local')+i,esc(n),'<b>'+esc(n)+'</b><small>'+a.bank+' '+a.channel+'</small>',json(p)===json(origin)?'active':''):''
   }).join('')
   return items?'<h4>'+name+'</h4>'+items:''
  }).join('')||'<p>해당하는 프리셋이 없습니다.</p>'
 }
 $('input').oninput=filter;filter();$('input').focus()
}
let continuation
function confirmBox(msg,label,fn){
 continuation=fn
 show(label,'<p>'+msg+'</p><div class="actions">'+button('close','취소','취소')+button('continue',label,label,'primary')+'</div>')
}
function loadPreset(p,device=false){
 origin=copy(p);tone=copy(p);undo=[];redo=[];other=null;side=0;live=false
 if(!device)readback=null
 render()
}
function selectPreset(p){
 modal.close()
 const go=()=>{loadPreset(p);toast('Mac 편집 모드 · LIVE 꺼짐')}
 if(pending())confirmBox('저장하지 않은 A/B 편집 내용을 버리고 다른 프리셋을 열까요?','프리셋 전환',go)
 else go()
}
function remember(p){undo.push(p);if(undo.length>100)undo.shift();redo=[]}
async function run(fn){
 if(working)return
 working=true;document.body.classList.add('busy')
 try{await fn()}finally{working=false;document.body.classList.remove('busy')}
}
function send(followAmp=false){
 if(!live)return
 return run(async()=>{
   try{
    const target=fields(tone)
    // A model selection lets the THR choose the matching cabinet. Full
    // snapshots (presets, A/B, undo) still specify their own cabinet.
    const key='GuitarProc.SpkSimType'
    if(followAmp)delete target[key]
    readback=await native('adjust',{target})
    if(followAmp){
     const selected=readback[key]
     if(!Number.isInteger(selected)||!cabs[selected])throw Error('앰프의 캐비닛 값을 확인할 수 없습니다. 현재 톤을 다시 읽어 주세요.')
     if(selected!==cab()){
      group(3).SpkSimType=selected
      render()
     }
    }
   }catch(e){
    ready=live=false;readback=null;header();error(e)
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
async function read(automatic=false){
 if(!automatic)modal.close()
 await run(async()=>{
  connecting=true;live=false;readback=null;header()
  try{
   const raw=await native('read'),p=fromDevice(raw)
   readback=raw;port=ready=true
   loadPreset(p,true)
   toast('THR30II · 현재 톤을 읽었습니다. LIVE는 꺼져 있습니다.')
  }catch(e){
   ready=false
   if(automatic)error(e)
   else show('USB 연결 확인','<p>'+esc(e.message||e)+'</p><div class="actions">'+button('read','다시 읽기','다시 읽기','primary')+'</div>')
  }finally{connecting=false;header()}
 })
}
const actions={
 close:()=>modal.close(),continue:()=>{modal.close();return continuation()},
 presets:library,
 open:async()=>{modal.close();const text=await native('open');if(text)selectPreset(validate(JSON.parse(text)))},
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
     local=list;tone=next;origin=copy(next);undo=[];redo=[];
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
 amps:()=>show('Amp models',`<div class="models">${banks.map((b,j)=>'<section><h4>'+b+'</h4>'+amps.slice(j*8,j*8+8).map(a=>button('model'+a.index,a.channel,'<b>'+a.channel+'</b><small>'+a.ref+'</small>',a===amp()?'active':'')).join('')+'</section>').join('')}</div>`,'wide'),
 cabs:()=>show('Cabinet','<div class="cablist">'+cabButtons()+'</div>'),
 usb:()=>show('THR30II Wireless','<p>'+(ready?'앰프와 직접 연결되었습니다.':port?'USB 포트가 감지됐습니다. 현재 톤을 읽으면 연결을 다시 시도합니다.':'THR30II를 USB로 연결하고 전원을 켜세요.')+' Yamaha 앱은 열 필요가 없습니다.</p><div class="actions">'+button('read','현재 톤 읽기','현재 톤 읽기','primary')+'</div>'),
 read:()=>{if(pending())confirmBox('저장하지 않은 A/B 편집을 버리고 현재 앰프 설정을 읽을까요?','기기 읽기',read);else return read()},
 live:()=>{
   if(live){live=false;header();toast('LIVE 꺼짐 · 현재 기기 소리는 유지됩니다.');return}
   confirmBox('현재 화면의 <b>'+esc(tone.data.meta.name)+'</b> 톤을 THR30II에 적용합니다. 이후 노브에서 손을 떼거나 모델을 선택하면 소리가 바뀝니다. 볼륨을 먼저 낮춰 주세요. 사용자 메모리에는 저장되지 않습니다.','LIVE 켜기',async()=>{
    try{
     if(!readback)await run(async()=>{readback=await native('read');fromDevice(readback)})
     port=ready=live=true;header();await send()
     if(live)toast('LIVE · THR30II 반영 확인')
    }catch(e){ready=live=false;readback=null;header();error(e)}
   })
 }
}
function swap(n){
 if(n===side)return
 const old=tone;tone=other||copy(origin);other=old;side=n;undo=[];redo=[];render();return send()
}
function step(d){
 const list=local.concat(factory)
 if(!list.length)return
 const i=list.findIndex(p=>json(p)===json(origin))
 selectPreset(list[i<0?(d>0?0:list.length-1):(i+d+list.length)%list.length])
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
  modal.close()
  switch(type){
   case 'page':screen=n;render();break
   case 'factory':selectPreset(factory[n]);break
   case 'local':selectPreset(local[n]);break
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
function move(d,v){
 v=Math.min(1,Math.max(0,v))
 const k=d.dataset.key,n=group(screen)[k]=Number((k==='Thresh'?v*96-96:v).toFixed(5))
 d.style.setProperty('--deg',v*280-140+'deg')
 d.setAttribute('aria-valuenow',v*10)
 d.setAttribute('aria-valuetext',display(k,n))
 d.querySelector('output').textContent=display(k,n)
}
document.onpointerdown=e=>{
 const d=e.target.closest('.dial')
 if(!d||working||drag||e.button!==0)return
 const k=d.dataset.key
 drag={d,old:copy(tone),start:norm(k,group(screen)[k]),x:e.clientX,y:e.clientY,id:e.pointerId}
 d.setPointerCapture(e.pointerId);d.classList.add('turn')
}
document.onpointermove=e=>{
 if(!drag||e.pointerId!==drag.id)return
 move(drag.d,drag.start+(drag.y-e.clientY+(e.clientX-drag.x)*.5)/(e.shiftKey?1500:210))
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
 move(d,norm(k,origin.data.tone[groups[screen]][k]??.5));changed(old,false)
}
document.onkeydown=e=>{
 if(modal.open||working||drag)return
 if(e.metaKey&&['s','z','o'].includes(e.key.toLowerCase())){
  e.preventDefault();dispatch(e.key.toLowerCase()==='z'?e.shiftKey?'redo':'undo':e.key.toLowerCase()==='o'?'open':'save');return
 }
 const d=e.target.closest('.dial')
 if(d&&e.key.startsWith('Arrow')){
  e.preventDefault()
  const k=d.dataset.key,old=copy(tone)
  move(d,norm(k,group(screen)[k])+(/Right|Up/.test(e.key)?1:-1)*(e.shiftKey?.001:.01));changed(old,false)
 }
}
let autoRead=false,checking=false
async function poll(){
 if(working||checking)return
 checking=true
 try{
  const before=tone,state=await native('status')
  if(working)return
  const was=port,wasReady=ready
  port=state!=='offline'
  ready=state==='ready'
  if(!ready){
   live=false;readback=null
   if(!port&&was)toast('USB 연결이 끊어졌습니다. Mac에서 계속 편집할 수 있습니다.',true)
  }
  if(was!==port||wasReady!==ready)header()
  if(port&&!ready&&autoRead&&(!was||wasReady)){
   if(tone!==before||pending()||modal.open||drag||other||undo.length||redo.length){
    toast('USB 감지 · 편집을 유지합니다. 필요하면 USB 버튼에서 현재 톤을 읽어 주세요.')
   }else await read(true)
  }
 }catch(e){port=ready=live=false;readback=null;header();error(e)}
 finally{checking=false}
}
async function start(){
 const data=await native('init')
 for(const text of data.factory){try{factory.push(validate(JSON.parse(text)))}catch(e){console.warn(e)}}
 local=JSON.parse(data.local).map(validate)
 loadPreset(local[0]||factory.find(p=>p.data.meta.name==='Plexity')||factory[0]||starter())
 autoRead=data.autoRead
 await poll()
 setInterval(poll,1500)
}
function starter(){
 const p={name:'Plexi','Amp':'THR10_Lead',FX2:'Phaser',FX3:'TapeEcho',FX4:'StandardSpring'}
 groups.forEach((_,i)=>keys(i,asset(i,p)).forEach(k=>p[liveKey(i,k)]=k==='Thresh'?-38:k==='@enabled'||k==='SpkSimType'?0:.5))
 return fromDevice(p)
}
start().catch(e=>{loadPreset(starter());error(e)})
