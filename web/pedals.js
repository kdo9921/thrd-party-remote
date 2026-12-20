'use strict'
const pedalDesigns={
 noiseGate:'compact',
 RedComp:'stomp',
 StereoSquareChorus:'stomp',
 BiasTremolo:'compact',
 Phaser:'stomp',
 L6Flanger:'compact',
 TapeEcho:'compact',
 L6DigitalDelay:'compact',
 StandardSpring:'compact',
 SmallRoom1:'space',
 LargePlate1:'space',
 ReallyLargeHall:'space'
}

function patchLead(side){
 return `<div class="leadCable ${side}" aria-hidden="true">
  <svg viewBox="0 0 500 140" preserveAspectRatio="none" fill="none">
   ${['#080808','#1b1a19','#262625','#464542','#141313'].map((color,i)=>
     `<path d="M504 32H437C314 32 280 119 140 119H-10" stroke="${color}" stroke-width="${[17,14,9,3,2][i]}" transform="translate(0 ${[0,-1,-2,-4,5][i]})"/>`).join('')}
  </svg><div class="plug"><b></b></div></div>`
}
// Use the editor's time scale. The device reports a normalized parameter, not milliseconds.
const segments=['abcdef','bc','abdeg','abcdg','bcfg','acdfg','acdefg','abc','abcdefg','abcdfg']
const segmentLines=['M3 2H13','M14 3V13','M14 15V25','M3 26H13','M2 15V25','M2 3V13','M3 14H13']
function timeDigits(value){
 return Array.from(value,c=>c==='.'?'<b></b>':
  `<svg viewBox="0 0 16 28" fill="none" stroke="currentColor" stroke-width="2.6">${segmentLines.map((d,i)=>
    `<path d="${d}" opacity="${segments[c]?.includes('abcdefg'[i])?1:.09}"/>`).join('')}</svg>`).join('')
}
function writeDigits(el,key,value,fine){
 const text=display(key,value,fine)
 el.innerHTML=timeDigits(text)
 el.setAttribute('aria-label',key+' '+text)
}
function updateDelay(fine=false){
 const clock=$('.delayTime')
 if(clock)writeDigits(clock,'Time',group(5).Time,fine)
}
function updateReverb(fine=false){
 const clock=$('.decayTime')
 if(clock)writeDigits(clock,'Decay',group(6).Decay,fine)
}
function trimFor(type,id){
 const digits=id==='L6DigitalDelay'?'<div class="digits delayTime" role="img"></div>':''
 const stamp=id==='StereoSquareChorus'?
  '<svg class="waveStamp" aria-hidden="true" viewBox="0 0 80 18" fill="none" stroke="currentColor" stroke-width="4"><path d="M1 9Q11 -5 21 9T41 9T61 9T81 9"/></svg>':''

 switch(type){
 case 'compact':
  return digits+'<div class="panel" aria-hidden="true">CHECK</div><div class="ports" aria-hidden="true"><span>⬅ OUTPUT</span><span>INPUT ⬅</span></div><div class="thumb" aria-hidden="true"></div>'
 case 'stomp':
  return stamp+'<div class="ports" aria-hidden="true"><span>OUTPUT</span><span>INPUT</span></div>'
 case 'space':
  return '<div class="digits decayTime" role="img"></div><div class="bankLine" aria-hidden="true"></div>'
 }
}
function pedal(s){
 const id=group(s)['@asset'],[name,...controls]=effects[s][id],on=enabled(s)
 const type=pedalDesigns[id]
 const foot=`<button class="foot" data-act="toggle${s}" aria-label="${name} ${ui.foot}" aria-pressed="${on}" title="${ui.foot}"><b></b></button>`
 const bank=type==='space'?['left','right'].map((act,i)=>{
  const label=i?ui.nextReverb:ui.previousReverb
  return `<button class="foot bankFoot ${act}" data-act="${act}" aria-label="${label}" title="${label}"><b></b></button>`
 }).join(''):''
 return `<article class="fx ${type} ${id} ${on?'lit':''}">
  ${patchLead('out')}${patchLead('in')}<div class="enclosure" aria-hidden="true"></div>
  ${trimFor(type,id)}<div class="fxname">${name}</div>
  <div class="knobs">${controls.map(knob).join('')}</div>
  <div class="switchrow"><span class="led" aria-hidden="true"></span>${foot}</div>${bank}
 </article>`
}
