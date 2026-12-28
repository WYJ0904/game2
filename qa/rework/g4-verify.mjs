// Verify the shipped bundle separately from the board compiler.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync,readdirSync} from 'node:fs'
import {join} from 'node:path'
const read=p=>JSON.parse(readFileSync(p,'utf8'))
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const dist=process.argv[2]||'dist'
const receipt=name=>read('performance/recording/'+name+'.json')
const r5=receipt('r5'),imports=receipt('imports'),edits=receipt('edits/edits')
const r6=receipt('r6'),g4=receipt('g4'),final=receipt('g4-final'),extra=receipt('additions')
const manifest=read('out/game-manifest.json')
assert.equal(r6.edition,r5.edition)
assert.equal(g4.edition,extra.edition)
assert.equal(final.edition,extra.edition)
assert.equal(r6.edition,'44708e055632040f')
assert.equal(g4.edition,'180e590fc87c8b95')
assert.deepEqual([imports,r5.takes,r6.takes,g4.takes,final.takes,edits].map(o=>Object.keys(o).length),[405,405,76,58,8,5])
const active=new Map(),extras=Map.groupBy(extra.records,r=>r.anchor)
for(const [id,a]of Object.entries(imports)){
 assert.equal(a.source,r5.takes[id].source)
 assert.equal(a.sha256,r5.takes[id].sha256)
 if(id!=='C02-010')active.set(id,{...a,sha256:edits[id]?.sha256||a.sha256,version:edits[id]?'R5-edit':'R5'})
}
for(const [version,list]of [['R6',r6.takes],['G4',g4.takes],['05',final.takes]]){
 for(const [id,row]of Object.entries(list)){
  const ref=active.get(id)||extra.records.find(r=>r.id===id)
  assert.equal(ref?.signature,row.signature,id)
  if(version==='R6')assert.equal(row.r5,ref.source)
  if(version==='05')assert.equal(ref.version,'G4')
  active.set(id,{...row,version})
 }
}
const map=new Map()
for(const y of [1,2,3]){
 const path='story/y'+y+'/scenes.json'
 const scenes=read(join(dist,path))
 assert.deepEqual(scenes,read(path))
 for(const s of scenes)for(const [i,l]of s.lines.entries())map.set(s.id+'-'+String(i).padStart(3,'0'),l)
}
assert.equal(map.size,923)
const sequence=[],ids=new Set()
const frames=read(join(dist,'illustrations.json'))
for(const frame of frames){
 const {id,scene,from,to,shot}=frame
 assert.equal(from,to)
 const key=scene+'-'+String(from).padStart(3,'0')
 const line=map.get(key),text=shot.rewrite||line.text
 assert(line)
 const cues=extras.get(key)?.map(r=>r.id)??[]
 if(Object.hasOwn(imports,key)&&key!=='C02-010')cues.push(key)
 const parts=shot.voice?[shot,shot.reply].filter(Boolean):[]
 assert.equal(parts.length,cues.length,id)
 let pos=0
 for(const [i,part]of parts.entries()){
  const name=cues[i],file='media/voice/'+name+'.mp3'
  const take=active.get(name),who=part.spoken||line.who,say=part.say||text
  assert.equal(part.voice,'./'+file,id)
  assert.equal(sha(JSON.stringify([who,say])),take.signature,name)
  assert(text.indexOf(say,pos)>=pos,name+' absent from subtitles')
  pos=text.indexOf(say,pos)+say.length
  assert.equal(manifest[file],take.sha256,name)
  if(!ids.has(name))assert.equal(sha(readFileSync(join(dist,file))),take.sha256,name)
  ids.add(name)
  sequence.push({id,voiceId:name,who,say,version:take.version,source:take.source,sha256:take.sha256,when:frame.when})
 }
}
assert.deepEqual([...ids].sort(),[...active.keys()].sort())
assert.deepEqual(readdirSync(join(dist,'media/voice')).sort(),[...ids].map(id=>id+'.mp3').sort())
assert(!ids.has('C02-009')&&!ids.has('C02-010'))
assert.deepEqual(sequence.filter(r=>r.id==='C09-032').map(r=>r.voiceId),['C09-031A','C09-032'])
const versions=Object.fromEntries(Object.entries(Object.groupBy([...active.values()],x=>x.version)).map(([k,v])=>[k,v.length]))
const summary={lines:map.size,frames:frames.length,voices:ids.size,bindings:sequence.length,spokenFrames:frames.filter(f=>f.shot.voice).length,pairs:frames.filter(f=>f.shot.reply).length,roles:new Set(sequence.map(x=>x.who)).size,versions}
assert.deepEqual([frames.length,ids.size,sequence.length,summary.spokenFrames,summary.pairs],[942,446,457,451,6])
assert.deepEqual(versions,{R5:325,'R5-edit':3,R6:60,G4:50,'05':8})
if(process.argv[3])writeFileSync(process.argv[3],JSON.stringify({summary,sequence},null,2))
console.log(summary)
