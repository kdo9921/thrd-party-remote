// Reference names are tonal inspirations in the user's "Amp & Cab Models" sheet.
// Device IDs and cabinet order follow the THR-II preset / USB format.
const banks=['Classic','Boutique','Modern'],channels=['Clean','Crunch','Lead','Hi Gain','Special','Bass','Acoustic','Flat']
const amps=[
 ['THR10C_Deluxe','Fender Deluxe','Deluxe','blackface','deluxe'],
 ['THR10C_DC30','Matchless DC30 · Mod','Chime','chime','dc30'],
 ['THR10_Lead','Marshall Plexi / Super Lead','Plexi','gold','plexi'],
 ['THR10_Modern','Mesa/Boogie Dual Rectifier','Rectifier','metal','rectifier'],
 ['THR10X_Brown1','EVH 5150 III · Channel 2','Brown','ivory','brown'],
 ['THR10_Bass_Eden_Marcus','Eden Terra Nova / Little Marcus','Terra','bass','terra'],
 ['THR10_Aco_Condenser1','Condenser Mic','Condenser','wood','condenser'],
 ['THR10_Flat','Neutral response','Flat','silver','neutral'],
 ['THR10C_BJunior2','Fender Blues Jr · Mod','Junior','tweed','junior'],
 ['THR10C_Mini','Dr. Z Mini Z · Mod','Mini','red','mini'],
 ['THR30_Blondie','Marshall 1987X · 50 W Mod','Blondie','cream','blondie'],
 ['THR30_FLead','German high gain','Feuer','steel','feuer'],
 ['THR10X_South','KRANK Krankenstein · Mod','South','metal','south'],
 ['THR10_Bass_Mesa','Mesa/Boogie Subway','Subway','steel','subway'],
 ['THR10_Aco_Tube1','Tube Mic','Tube','wood','tube'],
 ['THR10_Flat_B','Low boost','Flat B','silver','boost'],
 ['THR30_Carmen','Dr. Z Carmen Ghia','Carmen','red','carmen'],
 ['THR30_SR101','Vox AC30 / Matchless DC30','Royal','diamond','royal'],
 ['THR10_Brit','Marshall JCM800 · Mod','Brit 800','gold','brit800'],
 ['THR10X_Brown2','EVH 5150 III · Channel 3','Brown II','ivory','brown2'],
 ['THR30_Stealth','EVH Stealth · Channel 3 + Boost','Stealth','steel','stealth'],
 ['THR30_JKBass2','British vintage bass','Vintage','bass','vintage'],
 ['THR10_Aco_Dynamic1','Dynamic Mic','Dynamic','wood','dynamic'],
 ['THR10_Flat_V','Mid scoop','Flat V','silver','scoop']
].map(([id,ref,badge,skin,design],i)=>({id,ref,badge,skin,design,bank:banks[i>>3],channel:channels[i%8],index:i}))
const cabs=[
 ['British 4×12','1960A'],['American 4×12','MB Plate'],['Brown 4×12','PV 5150'],['Vintage 4×12','BGNR'],['Fuel 4×12','DZL'],['Juicy 4×12','ORG'],['Mods 4×12','HWT'],['American 2×12','TRVB'],['British 2×12','AC3'],['British Blues 2×12','BBRKR'],['Boutique 2×12','DC3'],['Yamaha 2×12','F100-212'],['California 1×12','MB Mk III'],['American 1×12','DRVB'],['American 4×10','Tweed'],['Boutique 1×12','Custom'],['Bypass','Cabinet off']
]
const groups=['Gate','FX1Compressor','Amp','Cab','FX2Effect','FX3EffectEcho','FX4EffectReverb'].map(n=>'THRGroup'+n)
const units=['GuitarProc','FX1','Amp','GuitarProc','FX2','FX3','FX4']
const effects=[
 {noiseGate:['Noise Gate','Thresh','Decay']},
 {RedComp:['Red Comp','Sustain','Level']},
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
