// Interaction races around live Web Audio and dual illustrations.
import {chromium} from 'playwright'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {createStory} from '../../dist/engine/story.js'
import {readScenes,routes} from '../routes.mjs'

const out=process.argv[2],url=process.env.QA_URL||'http://127.0.0.1:4174/'
assert.match(url,/^http:\/\/127\.0\.0\.1:\d+\/$/)
mkdirSync(out,{recursive:true})
const read=name=>JSON.parse(readFileSync('dist/'+name,'utf8'))
const sceneMap=await readScenes('dist')
const story=createStory(Object.values(sceneMap),read('contract.json'))
const shots=read('illustrations.json')
const settings={volume:.65,musicVolume:.62,ambientVolume:.5,sfxVolume:.78,voiceVolume:1,muted:false,speed:.5,hints:false}
const prefix='after-the-bell:v1:'
const value=data=>JSON.stringify({schemaVersion:1,contentVersion:'1.0.0',time:Date.now(),settings,...data})
const keys=['C01-025','C04-020','C05-029','C08-034','C02-010','C08-035']
const storage=keys.map((key,i)=>{
  const save=story.start(),answers=key.startsWith('C04')?routes.E2:routes.E1
  const target=shots.find(f=>f.id===key)
  while(save.scene!==target.scene||save.line!==target.from){
    const cue=story.point(save)
    assert(story.step(save,cue.seat?'seat':cue.choice?'choose':'next',answers[cue.choice]))
  }
  assert.deepEqual(story.restore(save),save)
  return {name:prefix+'slot:'+(i+1),value:value(save)}
})
storage.push({name:prefix+'profile',value:value({read:['C08.34','C08.35'],album:{}})})
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,ignoreDefaultArgs:['--mute-audio']})
const report={browser:browser.version(),checks:[],errors:[],trace:[]}
const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,storageState:{cookies:[],origins:[{origin:new URL(url).origin,localStorage:storage}]}})
page.on('pageerror',e=>report.errors.push(e.message))
page.on('response',r=>{if(r.status()>=400)report.errors.push([r.url(),r.status()])})
page.setDefaultTimeout(11000)
await page.addInitScript(()=>{
  const start=AudioBufferSourceNode.prototype.start, decode=AudioContext.prototype.decodeAudioData, raw=Response.prototype.arrayBuffer
  const paths=new WeakMap()
  window.eventsPlayed=[]
  Response.prototype.arrayBuffer=async function(){const b=await raw.call(this);paths.set(b,this.url);return b}
  AudioContext.prototype.decodeAudioData=async function(bytes){const a=await decode.call(this,bytes);paths.set(a,paths.get(bytes));return a}
  AudioBufferSourceNode.prototype.start=function(...args){
    eventsPlayed.push({at:performance.now(),heard:paths.get(this.buffer)?.split('/media/').pop(),
      visible:document.querySelector('.line')?.textContent,asset:document.querySelector('.backdrop')?.dataset.asset,menu:!!document.querySelector('dialog[open]')})
    return start.apply(this,args)
  }
})
const action=(key,n)=>page.locator('[data-action='+key+']'+(n?'[data-value="'+n+'"]':'')).first().tap()
const where=async()=>await page.locator('.backdrop').getAttribute('data-asset')
const expect=id=>page.waitForFunction(id=>document.querySelector('.backdrop')?.dataset.asset===id,id)
const load=async n=>{await action('slots');await action('load',n);await expect(keys[n-1])}
const plays=name=>page.evaluate(name=>eventsPlayed.filter(e=>e.heard===name),name)
const typed=()=>page.locator('.line').textContent()
const photo=id=>page.screenshot({path:join(out,id+'.jpg'),quality:92})
const intro=page.locator('.action-frame')
const shown=()=>intro.waitFor({state:'visible'})
const none=()=>intro.waitFor({state:'detached'})
let release
const slow=new Promise(r=>{release=r})
const held=shots.find(f=>f.id==='C04-021')
let delay=false
await page.route('**/'+held.shot.introPath.split('/').at(-1),async route=>{
  if(delay)await slow
  return route.continue()
})
try{
  await page.goto(url)
  await load(1)
  await action('next')
  await expect('C01-026')
  await page.waitForFunction(()=>document.querySelector('.line').textContent.length>=5)
  const before=await typed()
  const key='voice/C01-026.mp3'
  await action('settings')
  await page.waitForTimeout(550)
  assert.equal((await plays(key)).length,0)
  await action('close')
  const after=await typed()
  assert(after.startsWith(before)&&after.length<28)
  await action('next')
  await page.waitForFunction(()=>document.documentElement.dataset.voice==='speaking')
  assert.equal(await where(),'C01-026')
  assert.equal(await typed(),sceneMap.C01.lines[26].text)
  await action('history')
  await action('close')
  assert.equal((await plays(key)).length,1)
  await action('voice')
  await page.waitForFunction(()=>eventsPlayed.filter(e=>e.heard==='voice/C01-026.mp3').length===2)
  assert.equal((await plays(key)).length,2)
  report.checks.push({case:'menu before quote, reveal, history, explicit replay',before,after})
  await load(3)
  await action('next')
  await page.locator('.dialogue.warning').waitFor()
  await action('settings');await action('close')
  assert.equal((await plays('voice/C05-030.mp3')).length,0)
  assert.equal(await intro.count(),0)
  await action('skipWarning');await expect('C05-032')
  assert.equal((await plays('voice/C05-030.mp3')).length,0)
  report.checks.push('settings preserves warning, skipping starts no blocked line')
  await load(4);await action('next');await shown()
  await action('history');await action('close')
  await photo('mid-intro')
  assert.equal(await where(),'C08-035')
  await action('next')
  await none()
  assert.equal(await where(),'C08-035')
  assert.equal(await typed(),sceneMap.C08.lines[35].text)
  await action('next');await expect('C08-036')
  report.checks.push('history over action and reveal keep closing image before branch')
  await load(6)
  assert.equal(await intro.count(),0)
  await photo('restored')
  await load(4);await action('fast');await expect('C08-036')
  assert.equal(await intro.count(),0)
  assert.equal(await page.locator('[data-action=choose]').count(),4)
  report.checks.push('manual save opens on closing frame, fast stops at 4 choices')
  await load(5)
  await action('next');await shown()
  await action('next')
  await none();await expect('C02-011')
  await page.waitForFunction(()=>document.documentElement.dataset.voice==='speaking')
  assert.equal((await plays('voice/C02-011.mp3')).length,1)
  await action('next');await expect('C02-012')
  await page.waitForTimeout(1600)
  assert.equal(await where(),'C02-012')
  assert.equal(await intro.count(),0)
  report.checks.push('manual advance cancels animation timer and previous voice on next line')
  await page.emulateMedia({reducedMotion:'reduce'})
  delay=true
  await load(2);await action('next')
  await expect('C04-021')
  await action('auto')
  const readTime=1400+Array.from(sceneMap.C04.lines[21].text).length*88
  await page.waitForTimeout(readTime+140)
  assert.equal(await where(),'C04-021')
  assert.equal(await intro.count(),1)
  release()
  await shown()
  await intro.evaluate(img=>img.decode())
  await photo('delayed-first')
  await none()
  assert.equal(await where(),'C04-021')
  assert.equal(await page.locator('.backdrop').getAttribute('src'),held.path)
  await photo('delayed-second')
  await expect('C04-022')
  await action('auto')
  assert.equal((await plays('voice/C04-022.mp3')).length,1)
  report.checks.push('auto waits past normal reading time for a delayed intro and the closing frame')
  assert.deepEqual(report.errors,[])
  report.pass=true
}catch(e){
  report.failure=e.stack
  await photo('failure').catch(()=>{})
  throw e
}finally{
  release()
  report.trace=await page.evaluate(()=>eventsPlayed)
  writeFileSync(join(out,'report.json'),JSON.stringify(report,null,2))
  console.log(report.checks)
  await browser.close()
}
