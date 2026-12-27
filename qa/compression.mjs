import sharp from 'sharp'
import {mkdirSync,readFileSync,writeFileSync,copyFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {corners,photoCoordinates} from '../tools/photo.js'
const out=process.argv[2]
mkdirSync(out,{recursive:true})
const {files,photo,sourceBytes,webpBytes}=JSON.parse(readFileSync('out/compression.json'))
const raw=src=>sharp(src).ensureAlpha().raw().toBuffer()
const sha=f=>createHash('sha256').update(readFileSync(f)).digest('hex')
const active=readFileSync('out/active.txt','utf8').trim()
const info=JSON.parse(readFileSync('dist/illustrations.json'))
// SHA-256 of JSON.stringify(active) from the accepted 4b3c9f6 PNG build.
const old='6c2fb47ea86343b88cc1d682f8201545a11bf76d95531ccef2b4e050c24e7e32'
const bindings=f=>f.map(s=>({...s,path:s.path.replace(/\.[0-9a-f]{16}\.webp$/,'.png'),sprite:s.sprite?.replace(/\.[0-9a-f]{16}\.webp$/,'.png')}))
assert.equal(createHash('sha256').update(JSON.stringify(bindings(info))).digest('hex'),old)
const counts={alphaPlanes:0,checked:0}
for(const f of files){
  const target='dist/'+f.file
  assert.equal(sha(f.source),f.sourceSHA256)
  assert.equal(sha(target),f.sha256)
  assert.equal(sha(active+'/after-the-bell/'+f.file),f.sha256)
  const src=f.source.endsWith('graduation/reality.png')?'out/desk-composite.png':f.source
  const [a,b]=await Promise.all([raw(src),raw(target)])
  assert.equal(a.length,b.length)
  let err=0,n=0,alphaDiff=0
  for(let i=0;i<a.length;i+=4){
    if(a[i+3]!==b[i+3])alphaDiff++
    if(a[i+3]<128)continue
    for(let k=i;k<i+3;k++){ err+=(a[k]-b[k])**2;n++ }
  }
  assert.equal(alphaDiff,0)
  if(f.alpha)counts.alphaPlanes++
  f.visiblePSNR=Number((10*Math.log10(255**2*n/err)).toFixed(2))
  counts.checked++
}
const originals=execFileSync('git',['ls-tree','-r','--name-only','4b3c9f6','--','art-source','hub','media'],{encoding:'utf8'}).split('\n').filter(x=>x.endsWith('.png'))
execFileSync('git',['diff','--exit-code','4b3c9f6','--',...originals])
assert.equal(sha('art-source/graduation/group.png'),photo.groupSHA256)
for(const [i,point] of corners.entries()){
  const uv=photoCoordinates(...point)
  assert.ok(Math.abs(uv[0]-[0,1,1,0][i])<1e-7 && Math.abs(uv[1]-[0,0,1,1][i])<1e-7)
}
const desk=await raw('art-source/graduation/reality.png')
const composite=await raw('out/desk-composite.png')
let outside=0
for(let i=0;i<desk.length;i+=4) {
  const x=i/4%1672,y=Math.floor(i/4/1672)
  if(x>=295 && x<1379 && y>=148 && y<743)continue
  for(let k=0;k<4;k++)if(desk[i+k]!==composite[i+k])outside++
}
assert.equal(outside,0)
const endings=info.filter(s=>/^E[1-7]$/.test(s.scene)&&s.path.includes('/reality.'))
assert.equal(new Set(endings.map(s=>s.path)).size,1)
assert.equal(new Set(endings.map(s=>s.scene)).size,7)
const report={sourceBytes,webpBytes,counts,preservedMasters:originals.length,bindings:info.length,photo,identicalDeskOutsidePrint:outside===0,
  endings: [...new Set(endings.map(s=>s.scene))],sharedReality:endings[0].path,files}
writeFileSync(join(out,'report.json'),JSON.stringify(report,null,2))
const columns=['source','file','width','height','alpha','quality','originalBytes','bytes','reduction','visiblePSNR','sourceSHA256','sha256']
writeFileSync(join(out,'compression.csv'),'\ufeff'+columns.join(',')+'\n'+files.map(r=>columns.map(k=>r[k]).join(',')).join('\n'))
const details=[['approved/C08-02',605,130],['graduation/group',248,220],['graduation/reality',380,236],['campus/classroom',760,223],['portraits/qn',312,100],['objects/shoes',435,375]]
for(const [key,left,top] of details){
  const f=files.find(x=>x.source.endsWith('/'+key+'.png'))
  const region={left,top,width:392,height:334}
  const src=key==='graduation/reality'?'out/desk-composite.png':f.source
  const trial=await sharp(src).webp({quality:87,alphaQuality:100,effort:5,smartSubsample:true}).toBuffer()
  const crop=x=>sharp(x).extract(region).flatten({background:'#afb5bf'}).png().toBuffer()
  const inputs=await Promise.all([crop(src),crop(trial),crop('dist/'+f.file)])
  await sharp({create:{width:1192,height:334,channels:3,background:'#fff'}})
   .composite(inputs.map((input,i)=>({input,top:0,left:400*i}))).png().toFile(join(out,key.split('/').pop()+'.png'))
}
copyFileSync('out/desk-composite.png',join(out,'desk-composite.png'))
console.log(counts,sourceBytes,webpBytes,originals.length,info.length)