import test from 'node:test'
import assert from 'node:assert/strict'
import manifest from '../media/art-manifest.json' with {type:'json'}
import {readScenes,routes,project} from '../qa/routes.mjs'
import {createStory} from '../engine/story.js'
import spec from '../contract.json' with {type:'json'}
const scenes=await readScenes('.')
const story=createStory(Object.values(scenes),spec)
test('every shot has current dialogue and the seven reference paths match exactly one shot per line',()=>{
  const accounted=new Set()
  for (const shot of manifest.shots) {
    for(const d of shot.dialogue){
      const line=scenes[shot.scene].lines[d.line]
      assert.equal(line.text,d.text,shot.id)
      assert.ok(shot.from<=d.line && d.line<=shot.to)
      accounted.add(shot.scene+'.'+d.line)
    }
  }
  assert.equal(accounted.size,Object.values(scenes).reduce((n,s)=>n+s.lines.length,0))
  for(const [id,answers] of Object.entries(routes)) {
    const choices={}
    for(const {scene,line,cue} of project(scenes,answers,id==='E7')) {
      const hits=manifest.shots.filter(s=>s.scene===scene && s.from<=line && s.to>=line && story.matches(s,choices))
      assert.equal(hits.length,1,scene+'.'+line)
      if(cue.choice)choices[cue.choice]=answers[cue.choice]
    }
  }
})