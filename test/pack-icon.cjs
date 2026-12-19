const fs=require('fs')
function chunk(tag,data){
  const header=Buffer.alloc(8)
  header.write(tag)
  header.writeUInt32BE(data.length+8,4)
  return Buffer.concat([header,data])
}
const data=['icp4','ic11','icp5','ic12','ic07','ic13','ic08','ic14','ic09','ic10'].map((tag,i)=>{
  const s=[16,32,128,256,512][Math.floor(i/2)]
  return chunk(tag,fs.readFileSync('build/Studio.iconset/icon_'+s+'x'+s+(i%2?'@2x':'')+'.png'))
})
fs.writeFileSync('Studio.icns',chunk('icns',Buffer.concat(data)))
