import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {collectArt,inspectPng} from '../tools/art.js'
import {illustrations} from '../engine/illustrations.js'

const shots=[1,2,3].map((n,i)=>({id:'C08-0'+n,scene:'C08',from:[26,27,35][i],to:[26,34,36][i],path:'./media/cel/approved/C08-0'+n+'.1234567890abcdef.webp'}))
test('original image validation rejects truncation and non-image responses',()=>{
  const img=readFileSync('hub/sunset.png')
  assert.ok(inspectPng(img).width>0)
  assert.throws(()=>inspectPng(img.subarray(0,49)))
  assert.throws(()=>inspectPng(Buffer.from('<html>')))
  assert.throws(()=>collectArt({version:1,shots:[{...shots[0],path:'../other.png'}]},{C08:{lines:Array(42)}}))
})
test('C08 caches two upcoming frames and never paints a stale or failed request',async()=>{
  const requested=[],displayed=[]
  const select=illustrations(shots,()=>true,path=>{
    requested.push(path)
    return path.includes('02.')?Promise.reject(Error('missing')):Promise.resolve(true)
  })
  const show=line=>{
    const paint=path=>displayed.push(path)
    const image=select({scene:'C08',line,choices:{}},paint)
    if(image) paint(image)
  }
  show(25)
  assert.deepEqual(requested,shots.slice(0,2).map(s=>s.path))
  show(26); show(27); show(35)
  await new Promise(resolve=>setImmediate(resolve))
  assert.deepEqual(displayed,[shots[2].path])
  show(27); show(26)
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(requested.length,3)
  assert.equal(displayed.at(-1),shots[0].path)
})