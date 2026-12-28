import { chromium } from 'playwright'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { readScenes, routes } from '../routes.mjs'
import { createStory } from '../../dist/engine/story.js'

const out = process.argv[2] || "C:/Users/78252/Documents/下课见-V1.0-演出返工/layout"
const raw = await readFile('dist/illustrations.json')
const frames = JSON.parse(raw)
const story = createStory(Object.values(await readScenes('dist')),JSON.parse(await readFile('dist/contract.json')))
const settings = {volume:0, muted:true, speed:0, hints:true}
const base = {schemaVersion:1, contentVersion:'1.0.0', settings, time:Date.now()}
const profile = {...base, read:[], album:{E1:routes.E1,E2:routes.E2}}
const selected = new Map()
const pin = {
  P00:[0,12], C01:[8,9,10,15,16], C02:[4,5,6,7,8,11,20], C03:[2], C04:[13],
  C05:[24], C06:[17,21,22,23,30,31,35], C07:[0,3,4,23], C08:[33,34,35,36,44],
  C09:[7,12,13], C10:[5,6,17,21,23,43], C11:[9], C12:[26,44,45], C13:[28,50,59,60,61,66,68],
  C14:[5], C15:[14,15,16,17,18,19,20,25], E1:[23]
}
for (const [route,answers] of Object.entries({...routes, textTalk:{...routes.E3,D12:'talk'}, textSpace:{...routes.E3,D12:'space'}})) {
  const state = story.start()
  while (state.screen === 'play') {
    const {scene,line,choices}=state
    const cue=story.point(state)
    const frame=frames.find(f=>f.scene===scene && f.from===line && story.matches(f,choices))
    assert(frame,scene+'.'+line)
    const key=scene+'-'+String(line).padStart(3,'0')
    const keep=line===0||pin[scene]?.includes(line)||cue.choice||frame.shot.introPath||
      (frame.shot.mode==='chat'&&frame.shot.bg.startsWith('event/'))||frame.shot.bg==='endings/'+scene.toLowerCase()
    if (keep && !selected.has(key)) {
      const save={...base,...structuredClone(state)}
      assert.deepEqual(story.restore(save),state)
      selected.set(key,{save,frame,key,route,cue})
    }
    assert(story.step(state,cue.seat?(route==='E7'?'exit':'seat'):cue.choice?'choose':'next',answers[cue.choice]))
  }
}
const items=[...selected.values()]
assert.equal(new Set(items.map(i=>i.save.scene)).size,23)
const metadata={manifest:createHash('sha256').update(raw).digest('hex'),frames:frames.length,
  cases:items.length,missingPins:Object.entries(pin).flatMap(([scene,lines])=>lines.filter(n=>!items.some(i=>i.save.scene===scene&&i.save.line===n)).map(n=>[scene,n]))}
console.log(metadata)
await mkdir(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:['--mute-audio']})

import {inspect} from './inspect-layout.mjs'

async function run(width,height,url) {
  const label=width+'x'+height
  const dir=join(out,label)
  await mkdir(dir,{recursive:true})
  const page=await browser.newPage({viewport:{width,height},hasTouch:width<1000})
  const report={label,url,rows:[],errors:[],transitions:[]}
  page.setDefaultTimeout(8000)
  page.on('pageerror',e=>report.errors.push(e.message))
  page.on('response',r=>{if(r.status()>=400)report.errors.push(r.status()+' '+r.url())})
  const click=async(name,value)=>{
    const control=page.locator('[data-action="'+name+'"]'+(value==null?'':'[data-value="'+value+'"]')+':visible').last()
    if(width<1000)await control.tap()
    else await control.click()
  }
  try {
    await page.goto(url)
    for(let index=0;index<items.length;index+=6) {
      const batch=items.slice(index,index+6)
      await page.evaluate(({saves,profile})=>{
        const prefix='after-the-bell:v1:'
        localStorage.setItem(prefix+'profile',JSON.stringify(profile))
        saves.forEach((s,i)=>localStorage.setItem(prefix+'slot:'+(i+1),JSON.stringify(s)))
      },{saves:batch.map(i=>i.save),profile})
      await page.reload()
      for(const [i,item] of batch.entries()){
        const {frame,route,key,save,cue}=item
        const prev=batch[i-1]
        const contiguous=prev && prev.route===route && prev.save.scene===save.scene && prev.save.line+1===save.line && !prev.cue.choice && !prev.cue.seat
        if(contiguous){
          await click('next')
          report.transitions.push([prev.key,key])
        } else {
          await click('slots')
          await click('load',i+1)
        }
        await page.locator('.play[data-scene="'+save.scene+'"]').waitFor()
        if(await page.locator('.warning').count())await click('next')
        await page.waitForFunction(text=>document.querySelector('.line')?.textContent===text,frame.shot.rewrite||cue.text)
        if(frame.shot.introPath){
          if(contiguous){
            const first=page.locator('.action-frame')
            assert.equal(await first.getAttribute('src'),frame.shot.introPath,key)
            await first.evaluate(img=>img.decode())
            await page.screenshot({path:join(dir,key+'-intro.png')})
          }
          await page.locator('.action-frame').waitFor({state:'detached'})
        }
        await page.evaluate(async()=>{
          await Promise.all([...document.images].map(i=>i.decode()))
          await Promise.all(document.getAnimations().filter(a=>a.effect.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{})))
        })
        const row=await page.evaluate(inspect,frame)
        if(row.faults.length) console.log(label,key,row.faults)
        await page.screenshot({path:join(dir,key+'.png')})
        report.rows.push({key,route,...row})
      }
      console.log(label,report.rows.length)
    }
  }catch(e){report.errors.push(String(e));console.error(label,items[report.rows.length]?.key,e.message)}
  finally{await writeFile(join(dir,'report.json'),JSON.stringify(report,null,2));await page.close()}
  return {label,url,count:report.rows.length,transitions:report.transitions.length,errors:report.errors,issues:report.rows.filter(r=>r.faults.length).map(r=>r.key)}
}
try {
  const url=process.env.QA_URL||'http://127.0.0.1:4174/'
  assert.match(url,/^http:\/\/127\.0\.0\.1:\d+\/$/)
  const sizes=[[1366,768,url],[360,800,url],[800,360,url]]
  const selectedSizes=sizes.filter(([w,h])=>!process.argv[3]||process.argv[3]===w+'x'+h)
  assert.ok(selectedSizes.length,'Unknown viewport')
  const results=await Promise.all(selectedSizes.map(args=>run(...args)))
  const summary={...metadata,browser:browser.version(),results}
  await writeFile(join(out,'summary.json'),JSON.stringify(summary,null,2))
  console.log(summary)
  if(results.some(r=>r.errors.length||r.issues.length||r.count!==items.length))process.exitCode=1
}finally{await browser.close()}