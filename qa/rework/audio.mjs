import {chromium} from 'playwright'
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {createStory} from '../../dist/engine/story.js'
import {routes,readScenes} from '../routes.mjs'
import spec from '../../dist/contract.json' with {type:'json'}
const dir=process.argv[2], url=process.env.QA_URL||'http://127.0.0.1:4174/'
assert.match(url,/^http:\/\/127\.0\.0\.1:\d+\/$/)
mkdirSync(dir,{recursive:true})
const settings={volume:.7,musicVolume:.65,ambientVolume:.43,voiceVolume:.98,sfxVolume:.65,muted:false,hints:false,speed:0}
const story=createStory(Object.values(await readScenes('dist')),spec)
const state=story.start(), version={schemaVersion:1,contentVersion:'1.0.0',settings}
const prefix='after-the-bell:v1:'
while(state.scene!=='C01'||state.line!==7){
  const l=story.point(state)
  assert(story.step(state,l.seat?'seat':l.choice?'choose':'next',routes.E1[l.choice]))
}
const save={...state,...version,time:Date.now()}
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH})
const report={browser:browser.version(),errors:[],checks:[],levels:[],audio:[]}
try {
 const p=await browser.newPage({viewport:{width:1366,height:768},storageState:{cookies:[],origins:[{origin:new URL(url).origin,localStorage:[
 {name:prefix+'slot:1',value:JSON.stringify(save)},{name:prefix+'profile',value:JSON.stringify({...version,read:[],album:{}})}]}]}})
 p.on('pageerror',e=>report.errors.push(e.message))
 p.on('response',r=>{if(r.status()>=400)report.errors.push(r.status()+' '+r.url())})
 await p.addInitScript(()=>{
   const links=new WeakMap(),live=new Set(),paths=new WeakMap()
   window.stats={peak:0,voices:[],stopped:0,now:()=>[...live].flatMap(n=>paths.get(n.buffer)?.includes('/voice/')?[paths.get(n.buffer).split('/').at(-1)]:[]),live:()=>[...live].filter(x=>paths.get(x.buffer)?.includes('/voice/')).length}
   const original=Response.prototype.arrayBuffer
   Response.prototype.arrayBuffer=async function(){const bytes=await original.call(this);paths.set(bytes,this.url);return bytes}
   const decode=AudioContext.prototype.decodeAudioData
   AudioContext.prototype.decodeAudioData=async function(bytes){const buffer=await decode.call(this,bytes);paths.set(buffer,paths.get(bytes));return buffer}
   const connect=AudioNode.prototype.connect
   AudioNode.prototype.connect=function(dest,...args){links.set(this,dest);return connect.call(this,dest,...args)}
   const start=AudioBufferSourceNode.prototype.start
   AudioBufferSourceNode.prototype.start=function(...args){
     start.apply(this,args)
     live.add(this)
     const file=paths.get(this.buffer)||''
     if(file.includes('/music/'))window.music=this
     if(file.includes('/voice/'))stats.voices.push(file.split('/').at(-1))
     stats.peak=Math.max(stats.peak,stats.live())
     this.addEventListener('ended',()=>live.delete(this),{once:true})
   }
   const stop=AudioBufferSourceNode.prototype.stop
   AudioBufferSourceNode.prototype.stop=function(...args){
     if(!args.length && live.has(this)&&paths.get(this.buffer)?.includes('/voice/'))stats.stopped++
     if(!args.length)live.delete(this)
     return stop.apply(this,args)
   }
   stats.chain=()=>{
     const chain=[]
     for(let node=window.music;node;node=links.get(node)) if(node.gain)chain.push(node.gain.value)
     return chain
   }
 })
 await p.goto(url)
 const click=(a,n)=>p.locator('[data-action='+a+']'+(n==null?'':'[data-value="'+n+'"]')).first().click()
 const snapshot=async tag=>{
   const item=await p.evaluate(()=>({voice:document.documentElement.dataset.voice,active:stats.live(),files:stats.now(),stopped:stats.stopped,gain:stats.chain()}))
   report.levels.push({tag,...item});return item
 }
 const voice=async (key='C01-008')=>{
   await p.waitForFunction(key=>document.documentElement.dataset.voice==='speaking'&&stats.now().includes(key+'.mp3'),key,{timeout:7000})
   const heard=await snapshot(key)
   assert.deepEqual(heard.files,[key+'.mp3'])
   return heard
 }
 await click('slots');await click('load',1)
 await p.locator('.play').waitFor()
 await p.waitForFunction(()=>stats.chain().length>=3)
 await p.waitForTimeout(850)
 const a=await snapshot('before')
 await click('next');await voice()
 await p.waitForTimeout(180)
 const b=await snapshot('during')
 assert.ok(b.gain.at(-2)<a.gain.at(-2)*.5)
 await p.waitForFunction(()=>!stats.live())
 await p.waitForTimeout(500)
 const c=await snapshot('after')
 assert.ok(c.gain.at(-2)>.96)
 report.checks.push('BGM gain duck and restore during actual voice')
 await click('next');await voice('C01-009')
 await click('next');await voice('C01-010')
 await click('slots');await click('load',1)
 assert.equal((await snapshot('load')).active,0)
 await click('next');const beforeNext=await voice()
 await click('next')
 const lin=await voice('C01-009')
 assert.equal(lin.stopped,beforeNext.stopped+1)
 await click('next');const xu=await voice('C01-010')
 assert.equal(xu.stopped,lin.stopped+1)
 await click('history')
 await p.locator('[data-action=back]').last().click()
 await click('confirm')
 const back=await voice('C01-009')
 assert.equal(back.stopped,xu.stopped+1)
 report.checks.push('R5 Xu to Lin to Xu; rewind restarts Lin alone after stopping Xu')
 await click('slots');await click('load',1)
 await click('next');await voice()
 await click('fast')
 await p.waitForTimeout(75)
 assert.equal((await snapshot('fast')).active,0)
 await click('title')
 const v=await p.evaluate(()=>({peak:stats.peak,voices:stats.voices,stopped:stats.stopped}))
 Object.assign(report,v)
 assert.equal(v.peak,1)
 assert.ok(v.stopped>=3)
 report.checks.push('load, advance, rewind and fast stop prior recording without overlap')
 const all=Object.keys(JSON.parse(readFileSync('out/game-manifest.json'))).filter(x=>x.endsWith('.mp3'))
 report.audio=await p.evaluate(async files=>{
   const ctx=new AudioContext()
   const results=[]
   for(const file of files){
     const r=await fetch('./'+file)
     const buffer=await ctx.decodeAudioData(await r.arrayBuffer())
     const energy=buffer.getChannelData(0).some(v=>Math.abs(v)>.0005)
     results.push({file,duration:buffer.duration,status:r.status,energy})
   }
   await ctx.close()
   return results
 },all)
 assert.equal(report.audio.filter(x=>x.file.startsWith('media/voice/')).length,405)
 assert.ok(report.audio.every(f=>f.status===200&&f.energy&&f.duration>0))
 assert.deepEqual(report.errors,[])
 report.pass=true
} catch(e){report.failure=e.stack;throw e}finally{
 writeFileSync(join(dir,'report.json'),JSON.stringify(report,null,2))
 console.log(report.checks,report.stopped,report.audio.length,report.pass)
 await browser.close()
}