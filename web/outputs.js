'use strict'
// These two controls belong to the physical amp, never to an editable tone.
const outputs=(()=>{
 const strip=document.createElement('div')
 strip.className='outputs'
 strip.setAttribute('role','group')
 strip.setAttribute('aria-label',ui.outputs)
 const channels=[
  ['GuitarVolume','GUITAR',ui.guitarVolume],
  ['AudioVolume','AUDIO',ui.audioVolume]
 ]
 let levels={},sequence=0,reading=false,writing=false,move=null
 const pendingLevels=new Map()
 const valid=value=>Number.isFinite(value)&&value>=0&&value<=1
 const ticks=key=>pendingLevels.get(key)??Math.round(levels[key]*100)
 function paint(){
  for(const knob of strip.children){
   const key=knob.dataset.channel,enabled=ready&&valid(levels[key])
   const n=enabled?ticks(key):0,text=enabled?(n/10).toFixed(1):'—'
   knob.style.setProperty('--sweep',n*2.8+'deg')
   knob.tabIndex=enabled?0:-1
   knob.setAttribute('aria-disabled',String(!enabled))
   knob.setAttribute('aria-valuenow',String(n/10))
   knob.setAttribute('aria-valuetext',enabled?text:ui.unavailable)
   knob.querySelector('b').textContent=text
  }
 }
 function clear(){
  sequence++
  levels={};pendingLevels.clear();move=null
  paint()
 }
 async function refresh(){
  if(!ready||working||reading||writing||move||pendingLevels.size)return
  const request=sequence
  reading=true
  try{
   const values=await native('outputs')
   if(request!==sequence||!ready||move)return
   if(!channels.every(([key])=>valid(values?.[key])))throw Error()
   levels=values
   paint()
  }catch{
   if(request===sequence&&!move)clear()
  }finally{reading=false}
 }
 // Serialize against device readback, coalescing intermediate drag samples.
 async function flush(){
  if(writing||!pendingLevels.size)return
  if(!ready||working){pendingLevels.clear();paint();return}
  writing=true
  const [channel,target]=pendingLevels.entries().next().value
  const expected=levels[channel]
  try{
   const actual=await native('setOutput',{channel,ticks:target,expected})
   if(!ready||levels[channel]!==expected)return
   if(!valid(actual))throw Error()
   levels[channel]=actual
   if(pendingLevels.get(channel)===target)pendingLevels.delete(channel)
   paint()
  }catch{
   if(ready){
    clear()
    toast(ui.checkingVolume,true)
   }
  }finally{
   writing=false
   if(pendingLevels.size)flush()
   else if(ready&&!valid(levels[channel]))refresh()
  }
 }
 function edit(key,n){
  if(!ready||working||!valid(levels[key]))return
  const target=Math.max(0,Math.min(100,n))
  if(ticks(key)===target)return
  sequence++
  pendingLevels.set(key,target)
  paint()
  flush()
 }
 for(const [key,label,help] of channels){
  const knob=document.createElement('div')
  knob.className='output-knob'
  knob.dataset.channel=key
  knob.setAttribute('role','slider')
  knob.setAttribute('aria-label',label+' · '+help)
  knob.setAttribute('aria-valuemin','0')
  knob.setAttribute('aria-valuemax','10')
  knob.title=help+ui.knobHelp
  knob.innerHTML=`<span>${label}</span><div><b></b></div>`
  strip.append(knob)
  knob.onkeydown=e=>{
   if(!['ArrowUp','ArrowRight','ArrowDown','ArrowLeft'].includes(e.key))return
   e.preventDefault()
   edit(key,ticks(key)+(['ArrowUp','ArrowRight'].includes(e.key)?1:-1))
  }
  knob.onpointerdown=e=>{
   if(e.button!==0||move||drag||working||!valid(levels[key]))return
   knob.setPointerCapture(e.pointerId)
   move={id:e.pointerId,start:ticks(key),x:e.clientX,y:e.clientY}
  }
  knob.onpointermove=e=>{
   if(move?.id!==e.pointerId)return
   const distance=move.y-e.clientY+(e.clientX-move.x)*.5
   edit(key,move.start+Math.trunc(distance/3))
  }
  knob.onlostpointercapture=knob.onpointercancel=knob.onpointerup=e=>{
   if(move?.id===e.pointerId)move=null
  }
 }
 return {refresh,mount(header){
  header.append(strip)
  if(!ready)clear()
  else paint()
 }}
})()
