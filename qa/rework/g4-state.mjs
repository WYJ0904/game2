import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {writeFileSync} from 'node:fs'
import {readScenes,routes} from '../routes.mjs'
import {createStory} from '../../engine/story.js'
import spec from '../../contract.json' with {type:'json'}
const [base,output]=process.argv.slice(2)
const url=new URL(base)
assert.equal(url.hostname,'127.0.0.1')
const story=createStory(Object.values(await readScenes('.')),spec)
const data={},log=[],errors=[],prefix='after-the-bell:v1:'
const slot=story.start()
while(slot.scene!=='C01'||slot.line!==7){
 const cue=story.point(slot)
 assert(story.step(slot,cue.choice?'choose':cue.seat?'seat':'next',routes.E1[cue.choice]))
}
const version={schemaVersion:1,contentVersion:'1.0.0',settings:{volume:.65,muted:false,voiceVolume:1,musicVolume:.62,sfxVolume:.78,ambientVolume:.50,hints:false,speed:0},time:Date.now()}
const localStorage=[['profile',{read:['C01.7','C01.8','C01.9'],album:{}}],['slot:1',slot]].map(([k,x])=>({name:prefix+k,value:JSON.stringify({...x,...version})}))
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||chromium.executablePath()})
const page=await browser.newPage({storageState:{cookies:[],origins:[{origin:url.origin,localStorage}]}})
page.setDefaultTimeout(5000)
page.on('pageerror',e=>errors.push(e.message))
await page.addInitScript(()=>{
 const start=AudioBufferSourceNode.prototype.start,stop=AudioBufferSourceNode.prototype.stop,dec=AudioContext.prototype.decodeAudioData,read=Response.prototype.arrayBuffer
 const names=new WeakMap()
 window.log=[]
 Response.prototype.arrayBuffer=async function(){const b=await read.call(this);names.set(b,this.url);return b}
 AudioContext.prototype.decodeAudioData=async function(b){const name=names.get(b);const a=await dec.call(this,b);names.set(a,name);return a}
 for(const [action,f] of [['start',start],['stop',stop]])AudioBufferSourceNode.prototype[action]=function(...args){
  const name=names.get(this.buffer)
  if(name?.includes('/voice/'))window.log.push([action,name.split('/').at(-1),Math.round(performance.now()),document.querySelector('.backdrop')?.dataset.asset])
  return f.apply(this,args)
 }
})
const click=(k,v)=>page.locator('[data-action="'+k+'"]'+(v==null?'':'[data-value="'+v+'"]')).first().click()
const state=async key=>{await page.waitForTimeout(370);data[key]=await page.evaluate(()=>({text:document.querySelector('.line')?.textContent,status:document.documentElement.dataset.voice,starts:window.log.filter(r=>r[0]==='start').length,asset:document.querySelector('.backdrop')?.dataset.asset}))}
const settings=async(k,v)=>{await click('settings');if(k==='muted')await click('muted');else await page.locator('input[name="'+k+'"]').evaluate((s,v)=>{s.value=v;s.dispatchEvent(new Event('change',{bubbles:true}))},v);await click('close')}
try {
 await page.goto(base)
 await click('slots');await click('load',1)
 await settings('muted')
 await click('next')
 await state('muted')
 await settings('muted')
 await state('unmute')
 await click('voice')
 await state('replay')
 await settings('voiceVolume',0)
 await state('zero')
 await settings('voiceVolume',100)
 await state('restore')
 await click('next')
 await state('following')
 await page.waitForTimeout(520)
 await click('fast')
 await page.locator('[data-action=fast][aria-pressed=true]').click({timeout:140})
 await state('exitFast')
 const result={url:base,version:browser.version(),data,events:await page.evaluate(()=>window.log),errors}
 writeFileSync(output,JSON.stringify(result,null,2))
 console.log(result)
 if(url.port!=='4182'){
  assert.deepEqual(errors,[])
  assert.equal(data.muted.starts,0)
  assert.equal(data.unmute.starts,1)
  assert.equal(data.replay.starts,2)
  assert.equal(data.zero.starts,2)
  assert.equal(data.restore.starts,3)
  assert.equal(data.following.starts,4)
  assert.equal(data.exitFast.starts,5)
  assert.equal(data.exitFast.asset,'C01-009')
 }
}finally{await browser.close()}
