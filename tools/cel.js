import {readFileSync,existsSync,readdirSync} from 'node:fs'
import assert from 'node:assert/strict'
import {g4Voices} from './g4-voices.js'
import {inspectPng} from './art.js'
import {groupSource} from './photo.js'
import {dialogue as collectDialogue,lineId,readBoards,readJSON,r5Takes,takeStatus,sha} from './dialogue.js'

const retakes = new Set([
  'approved/C08-01','approved/C08-02','approved/C08-03','approved/confession','approved/quiet',
  'classmates/window','classmates/game','classmates/rock','classmates/chin','classmates/phone','classmates/support',
  'extra/shopping','extra/track','extra/rain','meals/arrival','meals/talk','meals/after',
  'graduation/backrow','graduation/pair','graduation/request','endings/e1','endings/e2'
])
const reviewedSources = {
  "endings/e3": "performance/retake/final/flyleaf-G4.png",
  "event/endChair": "performance/retake/final/chalk-G4.png",
  "event/y1Corner": "performance/retake/final/dutyTorch-G4.png",
  "support/history": "performance/retake/final/history-G2.png",
  "event/y2Bottle": "performance/retake/final/y2Bottle-G2.png",
  "graduation/backrow": "performance/retake/final/backrow-G4.png",
  "event/y3yard0": "performance/retake/final/school-lineup.png",
  "event/rollCall": "performance/retake/final/call-test.png",
  "event/historyBookmark": "performance/retake/final/bookmark-G4.png",
  "event/classCopy": "performance/retake/final/class-copy-G4.png",
  "event/endPrint": "performance/retake/final/endPrint-print-G4.png",
  "event/endWipe": "performance/retake/final/endWipe-print-G4.png"
}
function sourceFor(key) {
  if(reviewedSources[key])return reviewedSources[key]
  if(key==='graduation/group')return groupSource
  if(key==='approved/C08-02') return 'performance/actors/short-reference.png'
  if(retakes.has(key)) return 'performance/retake/'+key+'.png'
  if(key.startsWith('cg/') || key.startsWith('event/') || key.startsWith('actors/')) return 'performance/'+key+'.png'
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
      const event=key.startsWith('event/')
      assert.ok(portrait?ratio<=1.05 && bytes[25]===6:event?ratio>=.78&&ratio<=2.2:Math.abs(ratio-16/9)<.1,source+' 画幅或透明度')
      const file='media/cel/'+(portrait?key.replace(/^(actors\/\w+)\//,'$1-'):key)+'.png'
      assets.set(key,{key,source,file,portrait,...info})
    }
    return './'+assets.get(key).file
  }
  function audio(type,name) {
    const remaster='performance/mix/'+name+'.mp3'
    const source=type==='voice'?g4.sources.get(name):
      type!=='voice'&&existsSync(remaster)?remaster:'performance/'+type+'/'+name+'.mp3'
    assert.ok(existsSync(source),source)
    const path='media/'+type+'/'+name+'.mp3'
    sound.set(path,source)
    return './'+path
  }
  const boards=readBoards()
  const records=collectDialogue(scenes,boards)
  const takes=r5Takes(records)
  const edits=readJSON('performance/recording/edits/edits.json')
  for(const [id,edit] of Object.entries(edits)){
    assert.equal(records.get(id).who,records.get(edit.from).who,id+' 剪辑声线不符')
    assert.equal(takes[id].source,edit.source,id)
    assert.equal(takes[edit.from].source,edit.donor,id)
    assert.equal(sha(readFileSync('performance/recording/edits/'+id+'.mp3')),edit.sha256,id+' 剪辑文件已变')
  }
  assert.equal(Object.keys(readJSON('performance/recording/imports.json')).length,records.size,'R5 收据数不符')
  const g4=g4Voices(scenes,records,takes,edits)
  const status=takeStatus()
  const dialogue=[...records.values()].map(row=>{
    const {id,who,text,available}=row
    assert(available,id+' 缺 R5 配音')
    status(row)
    return {id,who,text,available,held:false,retired:!!row.retired}
  })
  for(const [scene,{lines}] of Object.entries(scenes)) {
    const list=boards[scene]
    assert.equal(list?.length,lines.length,scene)
    lines.forEach((line,i)=>{
      const {variants=[],...base}=list[i]
      const key=lineId(scene,i)
      const recording=records.has(key)&&!records.get(key).retired
      assert(!('voice' in base),key+' 配音只能由正式清单绑定')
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
        if(shot.intro){
          assert(shot.mode==='cg'&&shot.intro!==shot.bg&&shot.hold>=500&&shot.hold<=2400,id+' 动作切入时间')
          shot.introPath=asset(shot.intro)
        }
        if(shot.sfx===undefined&&line.sfx)shot.sfx=line.sfx
        if(shot.sfx&&shot.sfx!=='none')audio('audio',shot.sfx)
        const parts=g4.sequence.get(key)
        if(parts){
          const [first,second]=parts
          shot.voice=audio('voice',first.id)
          shot.spoken=first.who
          shot.say=first.text
          if(second){
            assert(line.text.indexOf(second.text)>line.text.indexOf(first.text),key+' 对戏次序')
            shot.reply={voice:audio('voice',second.id),spoken:second.who,say:second.text}
          }
        }else if(recording)shot.voice=audio('voice',key)
        active.push({id,scene,from:i,to:i,when:{...line.when,...when},path,actors,shot})
      }
    })
  }
  for(let i=1;i<=10;i++)audio('music',String(i).padStart(2,'0'))
  for(const id of 'room yard dorm street restaurant rain night door crack message plate page chair click'.split(' '))audio('audio',id)
  const recordings=readdirSync('performance/voice').filter(f=>f.endsWith('.mp3'))
  assert.equal(dialogue.filter(d=>d.available).length,recordings.length,'游离配音')
  for(const row of g4.added.values())dialogue.push({...row,available:g4.sources.has(row.id),held:!g4.sources.has(row.id)})
  return {active,assets:[...assets.values()],sound:Object.fromEntries(sound),dialogue:dialogue.filter(d=>!d.retired)}
}