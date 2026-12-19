'use strict'
const pedalDesigns={
 noiseGate:'compact',
 RedComp:'stomp',
 StereoSquareChorus:'compact',
 BiasTremolo:'compact',
 Phaser:'stomp',
 L6Flanger:'compact',
 TapeEcho:'echo',
 L6DigitalDelay:'digital',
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
// A loose tape loop runs across the heads between two rollers.
function tapeDeck(){
 const roller='<div class="spool"><b></b></div>'
 return `<div class="transport" aria-hidden="true">
  <svg viewBox="0 0 560 120" preserveAspectRatio="none">
   <defs>
    <linearGradient id="oxide" x2="0" y2="1"><stop stop-color="#0b0806"/><stop offset=".28" stop-color="#38271e"/><stop offset=".7" stop-color="#1a110d"/><stop offset="1" stop-color="#090807"/></linearGradient>
   </defs>
   <path class="ribbon" d="M42 81C21 16 68 1 69 35S42 93 88 74S106 3 91 22S105 99 134 75S157 8 143 20S127 89 161 66S173 1 193 20S183 98 218 62S222 -6 250 26S237 102 271 66S272 1 292 19S294 109 334 55S348 5 344 26S371 92 402 57S414 6 407 22S446 106 466 65S448 3 449 31S496 91 510 42Q531 5 544 35Q559 100 494 104H66Q41 104 42 81Z"/>
   <path class="tapeMarks" d="M44 88Q50 104 66 104H494Q526 104 532 79"/>
  </svg>
  ${roller}<div class="heads"><b></b><b></b><b></b><b></b></div>${roller}
 </div>
 <div class="echoStrip" aria-hidden="true">TAPE LOOP</div>
 <div class="meter" role="img">
  <svg viewBox="0 0 160 84">
   <path d="M13 41Q80 -11 147 41" stroke="#e9ebda" stroke-width="4" fill="none"/>
   <path d="M106 19Q128 26 147 41" stroke="#ff4b33" stroke-width="6" fill="none"/>
   ${Array.from({length:21},(_,i)=>`<path transform="rotate(${(i-10)*3.9} 80 120)" stroke="${i<14?'#efeedc':'#ff513d'}" stroke-width="2" d="M80 17v${i%5?6:12}"/>`).join('')}
   <text x="80" y="51" text-anchor="middle">FB</text>
   <path class="needle" d="M78 86L80 8L82 86Z" fill="#ffad6a"/>
  </svg>
 </div>`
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
 const {Time,Feedback}=group(5)
 const clock=$('.delayTime')
 if(clock)return writeDigits(clock,'Time',Time,fine)
 const meter=$('.meter')
 if(!meter)return
 // This connection reports parameters, not audio levels.
 meter.style.setProperty('--angle',(Feedback-.5)*80+'deg')
 meter.setAttribute('aria-label','Feedback '+display('Feedback',Feedback,fine))
 for(const part of all('.spool,.tapeMarks')){
  for(const motion of part.getAnimations())motion.playbackRate=1.6-Time*1.2
 }
}
function updateReverb(fine=false){
 const clock=$('.decayTime')
 if(clock)writeDigits(clock,'Decay',group(6).Decay,fine)
}
function trimFor(type){
 switch(type){
 case 'compact':
  return '<div class="panel" aria-hidden="true">CHECK</div><div class="ports" aria-hidden="true"><span>⬅ OUTPUT</span><span>INPUT ⬅</span></div><div class="thumb" aria-hidden="true"></div>'
 case 'stomp':
  return '<div class="ports" aria-hidden="true"><span>OUTPUT</span><span>INPUT</span></div>'
 case 'digital':
  return '<div class="channelStrip" aria-hidden="true"></div><div class="digits delayTime" role="img"></div>'
 case 'echo':return tapeDeck()
 case 'space':
  return '<div class="digits decayTime" role="img"></div><div class="bankLine" aria-hidden="true"></div>'
 }
}
function pedal(s){
 const id=group(s)['@asset'],[name,...controls]=effects[s][id],on=enabled(s)
 const type=pedalDesigns[id]
 const foot=`<button class="foot" data-act="toggle${s}" aria-label="${name} 풋스위치" aria-pressed="${on}" title="풋스위치"><b></b></button>`
 const bank=type==='space'?['left','right'].map((act,i)=>{
  const label=i?'다음 리버브':'이전 리버브'
  return `<button class="foot bankFoot ${act}" data-act="${act}" aria-label="${label}" title="${label}"><b></b></button>`
 }).join(''):''
 return `<article class="fx ${type} ${id} ${on?'lit':''}">
  ${patchLead('out')}${patchLead('in')}<div class="enclosure" aria-hidden="true"></div>
  ${trimFor(type)}<div class="fxname">${name}</div>
  <div class="knobs">${controls.map(knob).join('')}</div>
  <div class="switchrow"><span class="led" aria-hidden="true"></span>${foot}</div>${bank}
 </article>`
}
