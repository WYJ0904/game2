import sharp from 'sharp'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs'
import {basename,dirname} from 'node:path'
import {grade} from './uniform.js'
import masks from '../performance/uniform/masks.json' with {type:'json'}
import {composeDesk,deskSource,groupSource,corners} from './photo.js'

const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
const qualityByName={
  'graduation/group':94,'graduation/backrow':94,'graduation/reality':94,'graduation/pair':92,
  'approved/C08-01':92,'approved/C08-02':92,'approved/C08-03':92
}
export async function encodeArt(art,dir) {
  const input=[...art.assets,{source:'hub/sunset.png',file:'sunset.png'}]
  const remap=new Map()
  const reports=[]
  mkdirSync('out/encoded',{recursive:true})
  const composite=await composeDesk()
  writeFileSync('out/desk-composite.png',composite)
  const photo={groupSHA256:hash(readFileSync(groupSource)),deskSHA256:hash(readFileSync(deskSource)),compositeSHA256:hash(composite),corners}
  async function encode(asset) {
    const master=readFileSync(asset.source)
    let raw=asset.source===deskSource?composite:master
    const name=basename(asset.source)
    const adjustment=asset.key?.startsWith('event/')&&masks[name]
    if(adjustment){
      const mask=readFileSync('performance/uniform/'+name)
      assert.equal(hash(master),adjustment.master,name+' 校色前原画已变，须复核选区')
      assert.equal(hash(mask),adjustment.mask,name+' 选区已变')
      const {data,info}=await sharp(master).removeAlpha().raw().toBuffer({resolveWithObject:true})
      const area=await sharp(mask).greyscale().raw().toBuffer({resolveWithObject:true})
      const {width,height,channels}=info
      assert.equal(channels,3)
      assert.deepEqual([area.info.width,area.info.height],[width,height],name)
      grade(data,area.data,adjustment.lift,adjustment.warm)
      raw=await sharp(data,{raw:{width,height,channels}}).png({compressionLevel:1}).toBuffer()
    }
    const key=asset.key || asset.source.replace(/^art-source\//,'').replace(/\.png$/,'')
    const quality=qualityByName[key] ?? 87
    const original=await sharp(raw).metadata()
    const encoded='out/encoded/'+hash(raw)+'-'+sharp.versions.webp+'-'+quality+'.webp'
    const bytes=existsSync(encoded)?readFileSync(encoded):await sharp(raw).webp({quality,alphaQuality:100,effort:5,smartSubsample:true}).toBuffer()
    if(!existsSync(encoded))writeFileSync(encoded,bytes)
    const meta=await sharp(bytes).metadata()
    assert.deepEqual([meta.format,meta.width,meta.height,meta.hasAlpha],['webp',original.width,original.height,original.hasAlpha],key)
    assert.ok(!meta.exif && !meta.xmp && !meta.iptc && !meta.icc)
    if(asset.portrait || original.hasAlpha) {
      const alpha=src=>sharp(src).extractChannel('alpha').raw().toBuffer()
      assert.ok((await alpha(raw)).equals(await alpha(bytes)),key+' alpha changed')
    }
    const sha256=hash(bytes)
    const file=asset.file==='sunset.png'?'sunset.webp':asset.file.replace(/\.png$/,'.'+sha256.slice(0,16)+'.webp')
    remap.set('./'+asset.file,'./'+file)
    mkdirSync(dirname(dir+'/'+file),{recursive:true})
    writeFileSync(dir+'/'+file,bytes)
    const info={source:asset.source,sourceSHA256:hash(master),...(adjustment?{maskSHA256:adjustment.mask}:{}),file,sha256,quality,width:meta.width,height:meta.height,alpha:meta.hasAlpha,
      originalBytes:master.length,bytes:bytes.length,reduction:Math.round(10000*(1-bytes.length/master.length))/100}
    reports.push(info)
    Object.assign(asset,info)
  }
  for(let i=0;i<input.length;i+=4)await Promise.all(input.slice(i,i+4).map(encode))
  for(const shot of art.active) {
    shot.path=remap.get(shot.path)
    if(shot.shot.introPath){
      shot.shot.introPath=remap.get(shot.shot.introPath)
      assert(shot.shot.introPath,shot.id+' 缺少动作前帧')
    }
    for(const actor of shot.actors){ actor.src=remap.get(actor.src); assert.ok(actor.src) }
    assert.ok(shot.path)
  }
  assert.equal(new Set(art.active.map(s=>s.scene+'.'+s.from)).size,923)
  for(let n=1;n<=7;n++)assert.ok(art.active.some(s=>s.scene==='E'+n && s.path.includes('/graduation/reality.')))
  const sum=k=>reports.reduce((n,r)=>n+r[k],0)
  const result={codec:sharp.versions.webp,sharp:sharp.versions.sharp,photo,sourceBytes:sum('originalBytes'),webpBytes:sum('bytes'),files:reports.sort((a,b)=>a.file.localeCompare(b.file))}
  writeFileSync('out/compression.json',JSON.stringify(result,null,2))
  return Object.fromEntries(reports.map(r=>[r.file,r.sha256]))
}