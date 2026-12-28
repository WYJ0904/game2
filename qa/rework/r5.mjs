// Verify every compiled branch against the reviewed R5 edition, independently of
// the build's audio inventory. This cannot certify diction or the actual mix.
import assert from 'node:assert/strict'
import {readFileSync,readdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {readScenes} from '../routes.mjs'
import {dialogue,readBoards,readJSON,r5Takes,sha,lineId,editionOf} from '../../tools/dialogue.js'

const dist=process.argv[2]||'dist'
const scenes=await readScenes(dist)
const records=dialogue(scenes,readBoards())
const takes=r5Takes(records)
const edits=readJSON('performance/recording/edits/edits.json')
for(const [id,edit] of Object.entries(edits)){
  assert.equal(records.get(id).who,records.get(edit.from).who)
  assert.equal(takes[id].source,edit.source)
  assert.equal(takes[edit.from].source,edit.donor)
  assert.match(edit.pcm,/^[a-f0-9]{64}$/)
}
const imports=readJSON('performance/recording/imports.json')
const verify=(file,hash)=>assert.equal(sha(readFileSync(file)),hash,file)
const folder=join(dist,'media/voice')
assert.deepEqual(readdirSync(folder).sort(),[...records.keys()].map(id=>id+'.mp3').sort())
assert.deepEqual(Object.keys(imports).sort(),[...records.keys()].sort())
for(const [id,{signature}] of records){
  const {source,sha256}=takes[id]
  assert.deepEqual(imports[id],{signature,source,sha256},id)
  verify(join('performance/voice',id+'.mp3'),sha256)
  verify(join(folder,id+'.mp3'),edits[id]?.sha256??sha256)
  if(process.argv[3])verify(join(process.argv[3],id+'.wav'),source)
}
const bindings=[],seen=new Set()
const shots=readJSON(join(dist,'illustrations.json'))
for(const {scene,from,to,id,shot} of shots){
  assert.equal(from,to)
  const key=lineId(scene,from),row=records.get(key)
  const line=scenes[scene].lines[from]
  assert.equal(shot.voice,row?'./media/voice/'+key+'.mp3':undefined,id)
  assert.equal(line.who||shot.spoken,row?.who,id)
  if(!row)continue
  assert.equal(shot.say||shot.rewrite||line.text,row.text,id)
  assert((shot.rewrite||line.text).includes(row.text),id)
  seen.add(key)
  bindings.push({id,key,role:row.who,path:shot.voice})
}
assert.equal(seen.size,405)
const summary={edition:editionOf(records),masters:!!process.argv[3],sameRoleEdits:Object.keys(edits),unique:seen.size,roles:new Set(bindings.map(x=>x.role)).size,bindings:bindings.length,shots:shots.length}
assert.equal(summary.roles,26)
console.log(summary)
if(process.argv[4])writeFileSync(process.argv[4],JSON.stringify({summary,bindings},null,2))
