'use strict'
// Printed artwork is decorative. Controls and the time display read the THR model.
const repeatArt=(n,draw)=>Array.from({length:n},(_,i)=>draw(i)).join('')
const printArt=(body,box='0 0 500 200')=>
 `<svg class="print" aria-hidden="true" viewBox="${box}" preserveAspectRatio="none" fill="none" stroke="currentColor">${body}</svg>`
function facePrint(id){
 switch(id){
  case 'noiseGate':
   return printArt(`<g stroke-width="4">${repeatArt(2,i=>`<g transform="translate(${i?500:0},0) scale(${i?-1:1},1)"><path d="M0 90h44l10 -24 14 57 17 -94 17 144 15 -101 10 30 12 -12h76M216 55v70"/></g>`)}</g>`)
  case 'RedComp':
   return printArt('<path fill="currentColor" stroke="none" d="M18 154Q254 73 485 104L481 118Q212 96 18 154"/><path d="M80 145Q253 104 409 119" stroke-width="2"/>')
  case 'StereoSquareChorus':
   return printArt(repeatArt(8,i=>`<path d="M-10 ${100+i*11} C120 ${-40+i*22} 315 ${260-i*8} 510 ${42+i*18}" stroke="${i<3?'#e5fbff':i<6?'#418cb6':'#1b4f82'}" stroke-width="6"/>`))
  case 'BiasTremolo':
   return printArt(`<g stroke-width="2.6">${repeatArt(2,i=>`<g transform="translate(${i?500:0},0) scale(${i?-1:1},1)"><path d="M0 99h26q12 -99 24 0t24 0t24 0t24 0h22 M13 82h10m-10 34h10"/><path d="M150 99l6 -13 6 13 -6 13z" fill="currentColor"/></g>`)}</g>`)
  case 'Phaser':
   return printArt(repeatArt(6,i=>`<path stroke="${['#ffeab0','#ffd172','#f79728','#c54319','#7c2216','#41201a'][i]}" stroke-width="7" d="M-8 ${112+8*i} H106 C199 ${112+8*i} 199 ${5+8*i} 291 ${5+8*i} H510"/>`))
  case 'L6Flanger':
   return printArt(repeatArt(19,i=>`<path stroke="${i<9?'#e4aaff':'#98cafa'}" opacity=".85" stroke-width="1.5" d="M-10 ${28+i*9} C130 ${35-i*6} 150 ${310-i*10} 270 ${144-i*6} S399 ${-55+i*23} 510 ${16+i*8}"/>`))
  case 'StandardSpring':
   return printArt(`<circle cx="151" cy="108" r="67" fill="#e57047" stroke="none"/>
    <path fill="#49a99e" stroke="none" d="M0 47Q29 121 98 112C161 105 224 -17 298 70C251 49 233 138 350 141H500V200H0Z"/>
    ${repeatArt(5,i=>`<path d="M0 ${76+15*i}Q48 ${164+9*i} 163 ${101+11*i}T312 ${154+11*i}L510 ${145+14*i}" stroke="${i%2?'#085457':'#faf0cc'}" stroke-width="5"/>`)}
    <path fill="#074e50" stroke="none" d="M0 144Q55 206 165 149T330 181H500V200H0Z"/>`)
  case 'SmallRoom1':
   return printArt(repeatArt(6,i=>`<path stroke-width="3" transform="translate(${i*24} 0)" d="M16 152V44L115 4 218 44V152L115 192Z M115 192V83L16 44M115 83L218 44"/>`),'0 0 354 200')
  case 'LargePlate1':
   return printArt(repeatArt(2,j=>`<g stroke-width="2" transform="translate(${j?500:0},0) scale(${j?-1:1},1)">${repeatArt(6,i=>`<path d="M0 ${16+14*i}H${82-10*i}L122 100 ${82-10*i} ${184-14*i}H0"/>`)}<path d="M133 100l9 -21 9 21 -9 21Z" fill="currentColor"/></g>`))
  case 'ReallyLargeHall':
   return printArt(`<g stroke-width="1.2">${repeatArt(12,i=>`<ellipse cx="250" cy="217" rx="${311-i*13}" ry="${208-i*9}" opacity="${.78-i*.05}"/>`)}</g>
    <g fill="#f6ebff" stroke="none">${repeatArt(66,i=>`<circle cx="${(i*227)%497}" cy="${(i*i*23+13)%195}" r="${i%4*.4+.55}"/>`)}
     <path d="M99 89l3 12 11 3 -11 3 -3 13 -3 -13 -11 -3 11 -3ZM389 37l3 13 10 3 -10 3 -3 11 -3 -11 -10 -3 10 -3Z"/></g>`)
  default:return ''
 }
}

function patchLead(side){
 return `<div class="leadCable ${side}" aria-hidden="true">
  <svg viewBox="0 0 500 140" preserveAspectRatio="none" fill="none">
   ${['#080808','#1b1a19','#262625','#464542','#141313'].map((color,i)=>
     `<path d="M504 32H437C314 32 280 119 140 119H-10" stroke="${color}" stroke-width="${[17,14,9,3,2][i]}" transform="translate(0 ${[0,-1,-2,-4,5][i]})"/>`).join('')}
  </svg><div class="plug"><b></b></div></div>`
}
function tapeDeck(){
 const reel=`<div class="reel"><div class="spool">${repeatArt(3,i=>`<b style="--a:${i*120}deg"></b>`)}<em></em></div></div>`
 return `<div class="transport" aria-hidden="true">${reel}${reel}<div class="tapePath"></div><div class="heads"></div></div>`
}

// Use the editor's time scale. The device reports a normalized parameter, not milliseconds.
const segments=['abcdef','bc','abdeg','abcdg','bcfg','acdfg','acdefg','abc','abcdefg','abcdfg']
const segmentLines=['M3 2H13','M14 3V13','M14 15V25','M3 26H13','M2 15V25','M2 3V13','M3 14H13']
function timeDigits(value){
 return Array.from(value,c=>c==='.'?'<b></b>':
  `<svg viewBox="0 0 16 28" fill="none" stroke="currentColor" stroke-width="2.6">${segmentLines.map((d,i)=>
    `<path d="${d}" opacity="${segments[c]?.includes('abcdefg'[i])?1:.09}"/>`).join('')}</svg>`).join('')
}
function updateDelay(fine=false){
 if(screen!==5)return
 const {Time:value}=group(5)
 const clock=$('.delayTime')
 if(clock){
  const text=display('Time',value,fine)
  clock.innerHTML=timeDigits(text)
  clock.setAttribute('aria-label','Time '+text)
 }
 for(const wheel of all('.spool')){
  for(const motion of wheel.getAnimations())motion.playbackRate=1.6-value*1.2
 }
}
function pedal(s){
 const id=group(s)['@asset'],[name,...controls]=effects[s][id],on=enabled(s)
 const extra=id==='TapeEcho'?tapeDeck():id==='L6DigitalDelay'?'<div class="delayTime" role="img"></div>':''
 const foot=`<button class="foot" data-act="toggle${s}" aria-label="${name} 풋스위치" aria-pressed="${on}" title="풋스위치"><b></b></button>`
 return `<article class="fx ${id} ${on?'lit':''}">
  ${patchLead('out')}${patchLead('in')}<div class="enclosure" aria-hidden="true">${screws()}${facePrint(id)}</div>
  ${extra}<div class="fxname">${name}</div>
  <div class="knobs">${controls.map(knob).join('')}</div>
  <div class="switchrow"><span class="led" aria-hidden="true"></span>${foot}</div>
 </article>`
}
