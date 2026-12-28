// Local Chromium. Enter from a reconstructed predecessor, never by loading the cut itself.
import { chromium } from 'playwright'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { createStory } from '../../dist/engine/story.js'
import { readScenes, routes } from '../routes.mjs'

const [out,pattern='.'] = process.argv.slice(2)
const url=process.env.QA_URL||'http://127.0.0.1:4174/'
assert.match(url,/^http:\/\/127\.0\.0\.1:\d+\/$/)
const read=path=>JSON.parse(readFileSync(path,'utf8'))
const story=createStory(Object.values(await readScenes('dist')),read('dist/contract.json'))
const frames=read('dist/illustrations.json')
const cases=[]
for (const line of read('qa/rework/report/dist/audit.json').lines) {
  for (const view of line.views) {
    const frame=frames[view.frameIndex], {shot}=frame
    assert.equal(frame.path,view.path)
    const value=shot.rewrite || line.original.text
    const quote=shot.say ? value.indexOf(shot.say) : 0
    if (!shot.introPath && quote<1) continue
    const state=story.start(frame.scene==='E7'?'E7':'P00')
    while (state.scene!==frame.scene || state.line!==frame.from) {
      const cue=story.point(state)
      assert(story.step(state,cue.choice?'choose':cue.seat?'seat':'next',view.example[cue.choice]),frame.id)
    }
    assert.equal(frames.find(f=>f.scene===state.scene&&f.from===state.line&&story.matches(f,state.choices)).id,frame.id)
    const target=structuredClone(state)
    assert(story.rewind(state,state.history.length-1))
    assert.deepEqual(story.restore(state),state)
    cases.push({frame,quote,state,target,value})
  }
}
const paired=cases.filter(c=>c.frame.shot.introPath).map(c=>c.frame.id)
assert.deepEqual(paired.slice().sort(),[
  'C02-011','C04-021','C05-031','C06-050','C08-026','C08-030','C08-035','C09-011',
  'C12-040','C12-052','C13-060','C13-065','C13-070','C15-004','C15-016','C15-022','C15-027',
  'C15-031','E1-021','E3-007','E5-008','E5-017','E6-014','E7-012'
])
for(const [id,before,after] of [
  ['C12-040','event/historyNote','event/oldSchedule'],
  ['C13-060','event/cableWait','event/cableLit'],
  ['C13-070','event/cableLit','cg/darkphone'],
  ['C15-027','graduation/backrow','event/y3yard1']
]){
  const shot=frames.find(f=>f.id===id).shot
  assert.deepEqual([shot.intro,shot.bg],[before,after],id)
}
assert.equal(cases.filter(c=>c.quote>0).length,25)
const prefix='after-the-bell:v1:'
const settings={volume:.65,voiceVolume:1,ambientVolume:.5,musicVolume:.62,sfxVolume:.78,muted:false,speed:1,hints:false}
const save=data=>JSON.stringify({schemaVersion:1,contentVersion:'1.0.0',settings,time:Date.now(),...data})
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,ignoreDefaultArgs:['--mute-audio']})
const report={browser:browser.version(),art:createHash('sha256').update(readFileSync('dist/illustrations.json')).digest('hex'),errors:[],cases:[]}
mkdirSync(out,{recursive:true})
const flush=()=>writeFileSync(join(out,'cuts.json'),JSON.stringify(report,null,2))

function observe() {
  const array=Response.prototype.arrayBuffer,decode=AudioContext.prototype.decodeAudioData,start=AudioBufferSourceNode.prototype.start
  const paths=new WeakMap()
  const stats=window.cuts={voices:[],transitions:[]}
  Response.prototype.arrayBuffer=async function(){
    const data=await array.call(this);paths.set(data,this.url);return data
  }
  AudioContext.prototype.decodeAudioData=async function(data){
    const buffer=await decode.call(this,data);paths.set(buffer,paths.get(data));return buffer
  }
  AudioBufferSourceNode.prototype.start=function(...args){
    const name=paths.get(this.buffer)
    if(name?.includes('/voice/'))stats.voices.push({
      file:name.split('/').at(-1), time:performance.now(),
      id:document.querySelector('.backdrop')?.dataset.asset, shown:document.querySelector('.line')?.textContent,
      blocked:!!document.querySelector('.warning,dialog[open]'), context:this.context.state})
    return start.apply(this,args)
  }
  new MutationObserver(records=>{
    for(const r of records)for(const [op,nodes] of [['in',r.addedNodes],['out',r.removedNodes]]){
      for(const node of nodes)if(node.classList?.contains('action-frame'))stats.transitions.push({op,src:node.getAttribute('src'),time:performance.now()})
    }
  }).observe(document,{childList:true,subtree:true})
}

async function run(name,width,height,reducedMotion) {
  const mobile=name!=='pc', reduced=reducedMotion==='reduce'
  const tag=name+'-'+(reduced?'reduced':'normal')
  const dir=join(out,tag)
  const page=await browser.newPage({viewport:{width,height},hasTouch:mobile,isMobile:mobile,reducedMotion})
  page.setDefaultTimeout(8200)
  const tap=selector=>mobile?page.locator(selector).first().tap():page.locator(selector).first().click()
  const next=()=>tap('.advance')
  const select=(action,n)=>tap('[data-action='+action+']'+(n?'[data-value="'+n+'"]':''))
  const snap=id=>page.screenshot({path:join(dir,id+'.jpg'),quality:89})
  page.on('pageerror',e=>report.errors.push(e.message))
  page.on('response',r=>{if(r.status()>=400)report.errors.push([r.status(),r.url()])})
  await page.addInitScript(observe)
  const todo=cases.filter(c=>new RegExp(pattern).test(c.frame.id)&&(name==='pc'||c.frame.shot.introPath))
  mkdirSync(dir,{recursive:true})
  let current
  try{
    await page.goto(url)
    for(let i=0;i<todo.length;i+=6) {
      const rows=todo.slice(i,i+6)
      await page.evaluate(({prefix,profile,slots})=>{
        localStorage.setItem(prefix+'profile',profile)
        slots.forEach((item,j)=>localStorage.setItem(prefix+'slot:'+(j+1),item))
      },{prefix,profile:save({read:[],album:{E1:routes.E1,E2:routes.E2}}),slots:rows.map(c=>save(c.state))})
      await page.reload()
      for(const [j,{frame,quote,state,target,value}] of rows.entries()) {
        const {id,shot}=frame
        current=id
        const previous=story.point(state)
        await select('slots')
        await select('load',j+1)
        await page.locator('.screen.play').waitFor()
        assert.equal(await page.locator('.action-frame').count(),0,id+' restored to intro')
        const unlock=async()=>{
          if(!await page.locator('.dialogue.warning').count())return false
          assert.equal(await page.locator('.line,.action-frame').count(),0)
          assert.equal(await page.locator('.cinema.withheld').count(),1)
          await tap('.warning [data-action=next]')
          return true
        }
        await unlock()
        await page.evaluate(()=>{cuts.transitions=[];cuts.voices=[]})
        if(previous.choice)await select('choose',target.choices[previous.choice])
        else if(previous.seat)await select('seat')
        else await next()
        assert.equal(await page.locator('.backdrop').getAttribute('data-asset'),id)
        const warning=await unlock()
        const row={id,tag,warning}
        if(shot.introPath){
          const intro=page.locator('.action-frame')
          await intro.waitFor({state:'visible'})
          assert.equal(await intro.getAttribute('src'),shot.introPath)
          await intro.evaluate(n=>n.decode())
          assert.equal(await page.locator('.matte').getAttribute('src'),shot.introPath,id+' premature matte')
          await page.waitForTimeout(110)
          const layers=await page.evaluate(()=>Array.from(document.querySelectorAll('.cinema :is(.backdrop,.outgoing-frame,.action-frame)')).filter(n=>n.checkVisibility({visibilityProperty:true,opacityProperty:true})).map(n=>n.className))
          assert.deepEqual(layers,['action-frame'],id)
          await snap(id+'-open')
          await intro.waitFor({state:'detached'})
          row.transitions=await page.evaluate(()=>cuts.transitions)
          assert.deepEqual(row.transitions.map(t=>t.op),['in','out'],id)
          row.ms=Math.round(row.transitions[1].time-row.transitions[0].time)
          assert(row.ms>=shot.hold-15,id+' intro length '+row.ms)
        }
        await page.locator('.backdrop').evaluate(n=>n.decode())
        await page.locator('.line:not([aria-busy=true])').waitFor()
        assert.equal(await page.locator('.line').textContent(),value)
        assert.equal(await page.locator('.backdrop').getAttribute('src'),frame.path)
        assert(await page.locator('.backdrop').evaluate(n=>n.checkVisibility({visibilityProperty:true,opacityProperty:true})),id)
        if(shot.introPath){
          assert.equal(await page.locator('.matte').getAttribute('src'),frame.path,id+' closing matte')
          await snap(id+'-hold')
        }
        if(shot.voice){
          await page.waitForFunction(id=>cuts.voices.some(s=>s.id===id),id)
          const played=await page.evaluate(id=>cuts.voices.filter(s=>s.id===id),id)
          assert.equal(played.length,1,id)
          const [p]=played
          assert(p.shown.length>quote&&value.startsWith(p.shown)&&!p.blocked,id)
          if(reduced)assert.equal(p.shown,value)
          assert.equal('./media/voice/'+p.file,shot.voice)
          assert.equal(p.context,'running')
          row.voice={...p,quote}
        }
        report.cases.push(row)
      }
      flush()
    }
    console.log(tag,todo.length,'ok')
  }catch(e){
    console.error(tag,current)
    await snap('failed-'+current).catch(()=>{})
    throw e
  }finally{await page.close()}
}
try{
  for(const preference of ['no-preference','reduce']){
    for(const [name,w,h] of [['pc',1366,768],['portrait',390,844],['wide',844,390]])await run(name,w,h,preference)
  }
  assert.deepEqual(report.errors,[])
  report.completed=true
}finally{flush();await browser.close()}
