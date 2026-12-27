import test from 'node:test'
import assert from 'node:assert/strict'
import {createStory,ending} from '../engine/story.js'
import sample from '../sample.json' with {type:'json'}
import spec from '../contract.json' with {type:'json'}
const story=createStory([{id:'P00',lines:[{seat:true}]},...sample,{id:'E1',lines:[{text:'结束'}]}],spec)
test('seat, saved prompt, branch, rollback, different answer and credits',()=>{
  const s=story.start()
  assert.ok(story.step(s,'seat'))
  story.step(s,'next')
  const before=structuredClone(s)
  assert.equal(story.point(s).choice,'D01')
  assert.ok(!story.step(s,'choose','bad'))
  story.step(s,'choose','argue')
  assert.match(story.point(s).text,/攥/)
  assert.deepEqual(story.restore(s),s)
  story.rewind(s,2)
  assert.deepEqual(s,before)
  story.step(s,'choose','check')
  assert.match(story.point(s).text,/走/)
  story.step(s,'next')
  assert.equal(s.scene,'E1')
  story.step(s,'next')
  assert.equal(s.screen,'credits')
  assert.deepEqual(story.restore(s),s)
  before.choices.D01='check'
  assert.throws(()=>story.restore(before))
})
test('all ending priorities',()=>{
  const c={...story.memory}
  assert.equal(ending(c),'E1')
  assert.ok(story.original(c))
  c.D14='keep'
  assert.equal(ending(c),'E3')
  c.D10='stay'
  assert.equal(ending(c),'E5')
  c.D06='you'
  assert.equal(ending(c),'E4')
  c.D12='talk'
  assert.equal(ending(c),'E2')
  Object.assign(c,{D12:'space',D13:'away',D14:'group'})
  assert.equal(ending(c),'E6')
})