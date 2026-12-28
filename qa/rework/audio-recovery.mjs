// Actual Web Audio and Chromium decoding. Delays/corruption are local HTTP
// fixtures, not substitutions for the engine's scheduling or audio nodes.
import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {createStory} from '../../dist/engine/story.js'
import {readScenes,routes} from '../routes.mjs'
import spec from '../../dist/contract.json' with {type:'json'}

const out=process.argv[2],url=new URL(process.argv[3]||'http://127.0.0.1:4174/')
assert(out&&url.hostname==='127.0.0.1'&&url.protocol==='http:')
mkdirSync(out,{recursive:true})
const story=createStory(Object.values(await readScenes('dist')),spec)
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH})
const report={browser:browser.version(),url:url.href,checks:[],log:[],errors:[]}
const settings={volume:.65,muted:false,musicVolume:.62,voiceVolume:1,ambientVolume:.5,sfxVolume:.78,speed:.5,hints:false}
const profile={schemaVersion:1,contentVersion:'1.0.0',settings}
const key='after-the-bell:v1:'
const localStorage=[{name:key+'profile',value:JSON.stringify({...profile,read:[],album:{}})}]
for(const [i,[scene,index]] of [['C01',7],['C01',9],['C04',14],['C06',49],['C05',29],['C13',44]].entries()){
  const save=story.start()
  while(save.scene!==scene||save.line!==index){
    const line=story.point(save)
    assert(story.step(save,line.choice?'choose':line.seat?'seat':'next',routes.E1[line.choice]))
  }
  assert.deepEqual(story.restore(save),save)
  localStorage.push({name:key+'slot:'+(i+1),value:JSON.stringify({...save,...profile,time:Date.now()})})
}
const page=await browser.newPage({storageState:{cookies:[],origins:[{origin:url.origin,localStorage}]},viewport:{width:1280,height:720}})
page.setDefaultTimeout(14000)
page.on('pageerror',e=>report.errors.push(e.message))
const counts=new Map()
let releaseTrack
const gate=new Promise(r=>releaseTrack=r)
await page.route('**/*.mp3',async route=>{
  const name=new URL(route.request().url()).pathname.split('/media/').pop()
  const n=(counts.get(name)||0)+1
  counts.set(name,n)
  if(name==='music/07.mp3')await gate
  if(n===1&&['music/02.mp3','voice/C01-008.mp3'].includes(name))
    return route.fulfill({status:503,body:'temporary'})
  if(n===1&&['voice/C01-010.mp3','audio/room.mp3'].includes(name))
    return route.fulfill({status:200,contentType:'audio/mpeg',body:'corrupt'})
  return route.continue()
})
try{
  await page.addInitScript(()=>{
    const paths=new WeakMap(),codes=new WeakMap(),active=new Map(),log=[]
    window.ears={log,active:()=>Array.from(active.values())}
    const response=Response.prototype.arrayBuffer
    Response.prototype.arrayBuffer=async function(){
      const data=await response.call(this)
      paths.set(data,this.url.split('/media/').pop())
      return data
    }
    const decode=AudioContext.prototype.decodeAudioData
    AudioContext.prototype.decodeAudioData=async function(data){
      const name=paths.get(data)
      const buffer=await decode.call(this,data)
      codes.set(buffer,name)
      return buffer
    }
    const start=AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start=function(...args){
      const ctx=this.context
      window.ears.ctx=ctx
      const path=codes.get(this.buffer)
      log.push({e:'start',path,t:performance.now(),audioTime:ctx.currentTime,state:ctx.state,
        line:document.querySelector('.backdrop')?.dataset.asset,typing:!!document.querySelector('.typing')})
      active.set(this,path)
      this.addEventListener('ended',()=>active.delete(this),{once:true})
      return start.apply(this,args)
    }
    const stop=AudioBufferSourceNode.prototype.stop
    AudioBufferSourceNode.prototype.stop=function(...args){
      if(!args.length)active.delete(this)
      log.push({e:'stop',path:codes.get(this.buffer),t:performance.now(),at:args[0]||0})
      return stop.apply(this,args)
    }
  })
  const tap=(a,v)=>page.locator('[data-action="'+a+'"]'+(v==null?'':'[data-value="'+v+'"]')).first().click()
  const load=async n=>{await tap('slots');await tap('load',n)}
  const playing=path=>page.waitForFunction(p=>ears.active().includes(p),path)
  const asset=id=>page.waitForFunction(id=>document.querySelector('.backdrop')?.dataset.asset===id,id)
  const starts=async p=>page.evaluate(p=>ears.log.filter(r=>r.e==='start'&&r.path===p),p)
  await page.goto(url.href)
  assert.match(await page.title(),/下课见/)
  await page.locator('.cover .primary').waitFor()
  assert(!counts.size)
  await load(1)
  await playing('music/02.mp3')
  await playing('audio/room.mp3')
  assert.equal(counts.get('audio/room.mp3'),2)
  assert.equal(counts.get('music/02.mp3'),2)
  report.checks.push('HTTP 503 and corrupt ambient recovered on the same screen')
  await tap('next')
  await playing('voice/C01-008.mp3')
  const first=(await starts('voice/C01-008.mp3'))[0]
  assert.equal(first.line,'C01-008')
  assert(first.typing)
  assert(counts.get('voice/C01-008.mp3')>=2)
  report.checks.push('prefetch retry speaks during typing, before the last glyph')
  await tap('voice')
  await page.waitForFunction(()=>ears.log.filter(x=>x.path==='voice/C01-008.mp3'&&x.e==='start').length===2)
  assert.equal(await page.evaluate(()=>ears.active().filter(p=>p.startsWith('voice')).length),1)
  await load(2)
  await tap('next')
  await playing('voice/C01-010.mp3')
  assert(counts.get('voice/C01-010.mp3')>=2)
  report.checks.push('manual replay remains monophonic, next cue recovers from a decoding failure')
  const session=await page.context().newCDPSession(page)
  await session.send('Page.setWebLifecycleState',{state:'frozen'})
  await page.waitForTimeout(320)
  await session.send('Page.setWebLifecycleState',{state:'active'})
  await page.bringToFront()
  await page.waitForFunction(()=>!document.hidden&&ears.ctx.state==='running')
  await asset('C01-010')
  assert.equal((await starts('voice/C01-010.mp3')).length,1)
  report.checks.push('foreground recovery did not rewind or start a second voice')
  await load(3)
  await page.waitForTimeout(850)
  assert(await page.evaluate(()=>ears.active().includes('music/02.mp3')))
  assert.equal((await starts('music/07.mp3')).length,0)
  releaseTrack()
  await playing('music/07.mp3')
  const tracks=await page.evaluate(()=>ears.active())
  assert(tracks.includes('music/02.mp3')&&tracks.includes('music/07.mp3'))
  await page.waitForFunction(()=>!ears.active().includes('music/02.mp3'))
  report.checks.push('music 02 survives a delayed 07, both play during crossfade, 02 then retires')
  await load(4)
  await tap('next')
  await page.locator('.dialogue.warning').waitFor()
  assert(await page.locator('.cinema.withheld').count())
  await page.keyboard.press('h')
  assert(await page.locator('.dialogue.warning').isVisible())
  await page.screenshot({path:join(out,'before-consent.png')})
  await tap('next')
  await page.locator('.action-frame').waitFor()
  await page.screenshot({path:join(out,'teacher-first.png')})
  await page.locator('.action-frame').waitFor({state:'detached'})
  await page.screenshot({path:join(out,'student-response.png')})
  await asset('C06-050')
  await load(5)
  await tap('next')
  await page.locator('.dialogue.warning').waitFor()
  await tap('skipWarning')
  await asset('C05-032')
  assert.equal(await page.locator('.action-frame').count(),0)
  report.checks.push('warning conceals images, advancing exposes both shots, skip goes directly to aftermath')
  await load(1)
  await page.evaluate(async()=>{
    await ears.ctx.suspend()
    const resume=ears.ctx.resume.bind(ears.ctx)
    let open
    const permission=new Promise(resolve=>open=resolve)
    ears.open=()=>{ears.ctx.resume=resume;open()}
    ears.ctx.resume=async()=>{await permission;return resume()}
  })
  const num=(await starts('voice/C01-008.mp3')).length
  await tap('next')
  await page.waitForTimeout(550)
  assert.equal(await page.evaluate(()=>document.documentElement.dataset.voice),'pending')
  assert.equal((await starts('voice/C01-008.mp3')).length,num)
  await page.evaluate(()=>ears.open())
  await playing('voice/C01-008.mp3')
  assert.equal((await starts('voice/C01-008.mp3')).length,num+1)
  report.checks.push('suspended context waited for resume and played the same line exactly once')
  await tap('auto')
  await page.waitForFunction(()=>!ears.active().some(p=>p.startsWith('voice')))
  await asset('C01-009')
  await tap('auto')
  report.checks.push('automatic advance waits for the recording')
  assert.deepEqual(report.errors,[])
  report.pass=true
} catch(error){report.failure=error.stack;throw error}
finally{
  releaseTrack()
  report.counts=Object.fromEntries(counts)
  report.log=await page.evaluate(()=>ears.log)
  writeFileSync(join(out,'report.json'),JSON.stringify(report,null,2))
  console.log(report.checks)
  await browser.close()
}
