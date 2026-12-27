import {readFileSync,existsSync,readdirSync} from 'node:fs'
import assert from 'node:assert/strict'
import {inspectPng} from './art.js'
import {dialogue as collectDialogue,lineId,readBoards,readJSON,sha} from './dialogue.js'

const retakes = new Set([
  'approved/C08-01','approved/C08-02','approved/C08-03','approved/confession','approved/quiet',
  'classmates/window','classmates/game','classmates/rock','classmates/chin','classmates/phone','classmates/support',
  'extra/shopping','extra/track','extra/rain','meals/arrival','meals/talk','meals/after',
  'graduation/group','graduation/pair','graduation/request','endings/e1','endings/e2'
])
function sourceFor(key) {
  if(key==='approved/C08-02') return 'performance/actors/short-reference.png'
  if(retakes.has(key)) return 'performance/retake/'+key+'.png'
  if(key.startsWith('cg/') || key.startsWith('actors/')) return 'performance/'+key+'.png'
  return 'art-source/'+key+'.png'
}

export function stageArt(scenes) {
  const assets=new Map(),active=[],sound=new Map()
  function asset(key) {
    if (!assets.has(key)) {
      assert.match(key,/^[\w-]+\/[\w-]+(?:\/[\w-]+)?$/)
      const source=sourceFor(key)
      assert.ok(existsSync(source),'未交付 '+source)
      const bytes=readFileSync(source)
      const info=inspectPng(bytes)
      const portrait=key.startsWith('actors/')
      const ratio=info.width/info.height
      assert.ok(portrait?ratio<=1.05 && bytes[25]===6:Math.abs(ratio-16/9)<.1,source+' 画幅或透明度')
      const file='media/cel/'+(portrait?key.replace(/^(actors\/\w+)\//,'$1-'):key)+'.png'
      assets.set(key,{key,source,file,portrait,...info})
    }
    return './'+assets.get(key).file
  }
  function audio(type,name) {
    const source='performance/'+type+'/'+name+'.mp3'
    assert.ok(existsSync(source),source)
    const path='media/'+type+'/'+name+'.mp3'
    sound.set(path,source)
    return './'+path
  }
  const boards=readBoards()
  const records=collectDialogue(scenes,boards)
  const dialogue=[...records.values()].map(({id,who,text,available})=>({id,who,text,available}))
  if(existsSync('performance/recording/imports.json')){
    for(const [id,take] of Object.entries(readJSON('performance/recording/imports.json'))){
      const row=records.get(id)
      assert(row?.available&&row.signature===take.signature,id+' 外部录音或台词已变')
      assert.equal(sha(readFileSync('performance/voice/'+id+'.mp3')),take.sha256,id+' 外部录音内容已变')
    }
  }
  for(const [scene,{lines}] of Object.entries(scenes)) {
    const list=boards[scene]
    assert.equal(list?.length,lines.length,scene)
    lines.forEach((line,i)=>{
      const {variants=[],...base}=list[i]
      const key=lineId(scene,i)
      const recording=records.get(key)?.available
      for(const [j,v] of [...variants,{}].entries()){
        const {when,...overrides}=v
        const shot={...base,...overrides}
        const id=key+(when?'-v'+j:'')
        assert.ok(shot.action && shot.bg && Array.isArray(shot.cast),id)
        const actors=shot.cast.map(item=>{
          const [id,mood,outfit,pos]=item.split(':')
          return {id,mood,outfit,pos,focus:id===shot.focus,src:asset('actors/'+id+'/'+outfit+'-'+mood)}
        })
        const path=asset(shot.bg)
        if(recording)shot.voice=audio('voice',key)
        if(!shot.sfx && line.sfx)shot.sfx=line.sfx
        active.push({id,scene,from:i,to:i,when:{...line.when,...when},path,actors,shot})
      }
    })
  }
  for(let i=1;i<=10;i++)audio('music',String(i).padStart(2,'0'))
  for(const id of 'room yard dorm street restaurant rain night door crack message plate page chair click'.split(' '))audio('audio',id)
  const recordings=readdirSync('performance/voice').filter(f=>f.endsWith('.mp3'))
  assert.equal(dialogue.filter(d=>d.available).length,recordings.length,'游离配音')
  return {active,assets:[...assets.values()],sound:Object.fromEntries(sound),dialogue}
}