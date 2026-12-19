// Reference names are tonal inspirations in the user's "Amp & Cab Models" sheet.
// Device IDs and cabinet order follow the THR-II preset / USB format.
const banks=['Classic','Boutique','Modern'],channels=['Clean','Crunch','Lead','Hi Gain','Special','Bass','Acoustic','Flat']
const amps=[
 ['THR10C_Deluxe','Fender Deluxe Reverb','American 22','blackface','deluxe'],
 ['THR10C_DC30','Matchless DC-30 · Mod','Class A 30','chime','dc30'],
 ['THR10_Lead','Marshall 1959SLP · 100 W','Plexi','gold','plexi'],
 ['THR10_Modern','Mesa/Boogie Dual Rectifier','Dual Gain','metal','rectifier'],
 ['THR10X_Brown1','EVH 5150 III · Channel 2','Blue II','ivory','brown'],
 ['THR10_Bass_Eden_Marcus','Eden Terra Nova TN501','Bass 500','bass','terra'],
 ['THR10_Aco_Condenser1','Condenser Mic','Condenser','wood','condenser'],
 ['THR10_Flat','Neutral response','Neutral','silver','neutral'],
 ['THR10C_BJunior2','Fender Blues Junior · Mod','Club 15','tweed','junior'],
 ['THR10C_Mini','Dr. Z Mini Z · Mod','Mini 5','red','mini'],
 ['THR30_Blondie','Marshall 1987X · 50 W Mod','Plexi 1987X','gold','blondie'],
 ['THR30_FLead','German high gain · Blend','German Gain','steel','feuer'],
 ['THR10X_South','KRANK Krankenstein · Mod','Heavy Lead','metal','south'],
 ['THR10_Bass_Mesa','Mesa/Boogie Subway D-800','Bass 800','steel','subway'],
 ['THR10_Aco_Tube1','Tube Mic','Tube','wood','tube'],
 ['THR10_Flat_B','Low boost','Low Boost','silver','boost'],
 ['THR30_Carmen','Dr. Z Carmen Ghia','Chime 18','red','carmen'],
 ['THR30_SR101','VOX AC30 · Style','Chime 30','diamond','royal'],
 ['THR10_Brit','Marshall JCM800 · Mod','Brit 800','gold','brit800'],
 ['THR10X_Brown2','EVH 5150 III · Channel 3','Red III','ivory','brown2'],
 ['THR30_Stealth','EVH 5150 III S · CH 3 + Boost','Boost III','steel','stealth'],
 ['THR30_JKBass2','British bass · Original','British Bass','bass','vintage'],
 ['THR10_Aco_Dynamic1','Dynamic Mic','Dynamic','wood','dynamic'],
 ['THR10_Flat_V','Mid scoop','Mid Scoop','silver','scoop']
].map(([id,ref,badge,skin,design],i)=>({id,ref,badge,skin,design,bank:banks[i>>3],channel:channels[i%8],index:i}))
// THR name, reference, descriptive badge and optional secondary plate.
const cabs=[
 ['British 4×12','Marshall 1960A','British','Lead'],
 ['American 4×12','Mesa/Boogie Rectifier','American'],
 ['Brown 4×12','Peavey 5150','Brown','4×12'],
 ['Vintage 4×12','Bogner 4×12','Vintage'],
 ['Fuel 4×12','Diezel 4×12','Fuel'],
 ['Juicy 4×12','Orange 4×12','Citrus'],
 ['Mods 4×12','Hiwatt 4×12','Mods'],
 ['American 2×12','Fender Twin Reverb','Twin'],
 ['British 2×12','VOX AC30','Chime 30'],
 ['British Blues 2×12','Marshall Bluesbreaker','Blues'],
 ['Boutique 2×12','Matchless DC-30','Class A'],
 ['Solid State 2×12','Yamaha F100-212','Solid State'],
 ['California 1×12','Mesa/Boogie Mark III','California'],
 ['American 1×12','Fender Deluxe Reverb','American'],
 ['American 4×10','Fender Tweed · Style','Tweed'],
 ['Boutique 1×12','Japanese custom cabinet',''],
 ['Bypass','Cabinet off','']
]
const groups=['Gate','FX1Compressor','Amp','Cab','FX2Effect','FX3EffectEcho','FX4EffectReverb'].map(n=>'THRGroup'+n)
const units=['GuitarProc','FX1','Amp','GuitarProc','FX2','FX3','FX4']
const effects=[
 {noiseGate:['Noise Gate','Thresh','Decay']},
 {RedComp:['Compressor','Sustain','Level']},
 {},{},
 {StereoSquareChorus:['Chorus','Freq','Depth','Pre','Feedback','@wetDry'],BiasTremolo:['Tremolo','Speed','Depth','@wetDry'],Phaser:['Phaser','Speed','Feedback','@wetDry'],L6Flanger:['Flanger','Freq','Depth','@wetDry']},
 {TapeEcho:['Tape Echo','Time','Feedback','Bass','Treble','@wetDry'],L6DigitalDelay:['Digital Delay','Time','Feedback','Bass','Treble','@wetDry']},
 {StandardSpring:['Spring','Time','Tone','@wetDry'],SmallRoom1:['Room','Decay','PreDelay','Tone','@wetDry'],LargePlate1:['Plate','Decay','PreDelay','Tone','@wetDry'],ReallyLargeHall:['Hall','Decay','PreDelay','Tone','@wetDry']}
]
const ampKnobs=['Drive','Bass','Mid','Treble','Master']
const asset=(i,live)=>['noiseGate','RedComp',live.Amp,'speakerSimulator',live.FX2,live.FX3,live.FX4][i]
function keys(i,id){
 if(i===2)return ampKnobs
 if(i===3)return ['SpkSimType']
 if(!Object.hasOwn(effects[i],id))throw Error('지원하지 않는 이펙트 모델입니다.')
 return [...effects[i][id].slice(1),'@enabled']
}
function liveKey(i,k){
 if(k==='@enabled')return 'GuitarProc.'+(i===0?'Gate':units[i])+'Enable'
 if(k==='@wetDry')return 'GuitarProc.'+units[i]+(i===6?'WetSend':'Mix')
 return units[i]+'.'+k
}
function fromDevice(live){
 const tone={global:{THRPresetParamTempo:110}}
 groups.forEach((g,i)=>{
   const id=asset(i,live), obj=tone[g]={'@asset':id}
   for(const k of keys(i,id)){
     const n=live[liveKey(i,k)]
     if(!Number.isFinite(n))throw Error('THR 파라미터가 누락되었습니다.')
     obj[k]=k==='@enabled'?!!n:n
   }
 })
 return validate({schema:'L6Preset',version:5,meta:{original:0,pbn:0,premium:0},data:{device:2359298,device_version:20971617,meta:{name:live.name||'THR Tone',tnid:0},tone}})
}
function fields(p){
 const result={}
 groups.forEach((g,i)=>{
   const obj=p.data.tone[g],id=obj['@asset']
   if(i===2||i>=4)result[units[i]]=id
   for(const k of keys(i,id))result[liveKey(i,k)]=Number(obj[k])
 })
 return result
}
const model=p=>amps.find(a=>a.id===p.data.tone[groups[2]]['@asset'])
function validate(p){
 const fail=()=>{throw Error('THR-II 기타용 .thrl6p 프리셋을 확인하세요.')}
 if(p?.schema!=='L6Preset'||typeof p.data?.meta?.name!=='string'||!p.data.tone||!model(p))fail()
 groups.forEach((g,i)=>{
   const obj=p.data.tone[g]
   if(!obj)fail()
   for(const k of keys(i,obj['@asset'])){
     const v=obj[k]
     if(k==='@enabled'?typeof v!=='boolean':!Number.isFinite(v)||(k==='Thresh'?v< -96||v>0:k==='SpkSimType'?!Number.isInteger(v)||!cabs[v]:v<0||v>1))fail()
   }
 })
 return p
}
