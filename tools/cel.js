import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import direction from '../art-source/direction.json' with {type:'json'}
import framing from '../art-source/framing.json' with {type:'json'}
import manifest from '../media/art-manifest.json' with {type:'json'}
import {inspectPng} from './art.js'

export function stageArt(scenes) {
  const assets=new Map()
  const active=[]
  function asset(name) {
    if(!assets.has(name)) {
      assert.match(name,/^[\w-]+\/[\w-]+$/)
      const source='art-source/'+name+'.png'
      const info=inspectPng(readFileSync(source))
      const portrait=name.startsWith('portraits/')
      const ratio=info.width/info.height
      assert.ok(portrait ? ratio<1 : Math.abs(ratio-16/9)<0.08,source)
      assets.set(name,{source,file:'media/cel/'+name+'.png',portrait,...info})
    }
    return './'+assets.get(name).file
  }
  for(const shot of manifest.shots) {
    const {id,scene,when}=shot
    const timeline=direction[scene]
    assert.equal(timeline[0][0],0)
    for(let i=shot.from;i<=shot.to;i++) {
      const line=scenes[scene].lines[i]
      assert.ok(shot.dialogue.some(d=>d.line===i && d.text===line.text),id+' stale')
      const marker=timeline.findLast(([from])=>from<=i)
      let [,name,actor]=marker
      if(scene==='C13' && shot.bg==='messages') name='objects/messages'
      const path=asset(name)
      const sprite=actor?asset('portraits/'+actor):undefined
      const previous=active.at(-1)
      if(previous?.id===id && previous.path===path && previous.sprite===sprite)previous.to=i
      else active.push({id,scene,from:i,to:i,when,path,sprite,focus:framing[name]})
    }
  }
  return {active,assets:[...assets.values()]}
}