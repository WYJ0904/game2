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
    const keep=pin[scene]?.includes(line)||cue.choice||frame.shot.bg==='endings/'+scene.toLowerCase()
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

function inspect(frame) {
  const faults=[]
  const box=el=>el.getBoundingClientRect()
  const caption=box(document.querySelector('.caption'))
  const header=box(document.querySelector('.play header'))
  const bg=document.querySelector('.backdrop')
  const nodes=[...document.querySelectorAll('.ensemble img.actor')]
  if(nodes.length!==frame.actors.length)faults.push('cast count')
  if(bg.getAttribute('src')!==frame.path || !bg.naturalWidth)faults.push('background')
  for(const el of document.querySelectorAll('.play button:not(.advance),.line,.speaker,.caption,.chapter,.chat .previous')){
    const r=box(el)
    if(r.x<-1||r.y<-1||r.right>innerWidth+1||r.bottom>innerHeight+1||el.scrollWidth>el.clientWidth+1&&el.clientWidth)faults.push('overflow '+(el.dataset.action||el.className))
    if(el.matches('button')&&!el.disabled&&!el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))faults.push('obscured '+el.dataset.action)
  }
  if(['cg','insert'].includes(frame.shot.mode) && (getComputedStyle(bg).objectFit!=='contain'||box(bg).bottom>caption.top+1||box(bg).top<header.bottom-1))faults.push('cropped CG')
  const occupied=new Uint8Array(innerHeight*innerWidth)
  const cast=nodes.map(node=>{
    const {id,pos,mood,outfit}=node.dataset
    const expected=frame.actors.find(a=>a.id===id)
    if(!expected||expected.pos!==pos||expected.mood!==mood||expected.outfit!==outfit||
      node.getAttribute('src')!==expected.src||expected.focus!==node.classList.contains('focused'))faults.push('cast mismatch '+id)
    const r=box(node)
    const scale=Math.min(r.width/node.naturalWidth,r.height/node.naturalHeight)
    const w=node.naturalWidth*scale,h=node.naturalHeight*scale
    const x=Math.round(r.x+(r.width-w)/2),y=Math.round(r.bottom-h)
    const canvas=document.createElement('canvas')
    canvas.width=Math.ceil(w);canvas.height=Math.ceil(h)
    const ctx=canvas.getContext('2d')
    ctx.drawImage(node,0,0,w,h)
    const rgba=ctx.getImageData(0,0,canvas.width,canvas.height).data
    let visible=0,overlap=0,cropped=0,top=innerHeight,bottom=0,left=innerWidth,right=0
    for(let i=0;i<rgba.length;i+=4) {
      if(rgba[i+3]<160)continue
      const px=x+i/4%canvas.width,py=y+Math.floor(i/4/canvas.width)
      visible++
      if(px<0||px>=innerWidth||py<header.bottom-1||py>=caption.top+1){cropped++;continue}
      const k=py*innerWidth+px
      if(occupied[k]) overlap++
      occupied[k]=1
      top=Math.min(top,py);bottom=Math.max(bottom,py);left=Math.min(left,px);right=Math.max(right,px)
    }
    if(!visible||overlap||cropped)faults.push(id+' overlap='+overlap+' cropped='+cropped)
    return {id,pos,mood,outfit,visible,overlap,cropped,left,right,top,bottom}
  })
  return {cast,faults,caption:caption.top,mode:frame.shot.mode,bg:frame.shot.bg}
}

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
  const sizes=[[1366,768,'http://127.0.0.1:4174/'],[360,800,'http://127.0.0.1:4174/'],[800,360,'http://127.0.0.1:4174/']]
  const selectedSizes=sizes.filter(([w,h])=>!process.argv[3]||process.argv[3]===w+'x'+h)
  assert.ok(selectedSizes.length,'Unknown viewport')
  const results=await Promise.all(selectedSizes.map(args=>run(...args)))
  const summary={...metadata,browser:browser.version(),results}
  await writeFile(join(out,'summary.json'),JSON.stringify(summary,null,2))
  console.log(summary)
  if(results.some(r=>r.errors.length||r.issues.length||r.count!==items.length))process.exitCode=1
}finally{await browser.close()}