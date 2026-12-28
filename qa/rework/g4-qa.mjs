import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {readScenes} from '../routes.mjs'
import {createStory} from '../../dist/engine/story.js'
export const json=path=>JSON.parse(readFileSync(path,'utf8').replace(/^\uFEFF/,''))
export const scenes=await readScenes('dist')
export const story=createStory(Object.values(scenes),json('dist/contract.json'))
export const frames=json('dist/illustrations.json')
export const prefix='after-the-bell:v1:'
export const version={schemaVersion:1,contentVersion:'1.0.0',time:Date.now()}
export const defaults={speed:1,volume:.65,muted:false,hints:false,voiceVolume:1,musicVolume:.62,ambientVolume:.5,sfxVolume:.78}
export const url=process.env.QA_URL||'http://127.0.0.1:4183/'
assert.equal(new URL(url).hostname,'127.0.0.1')
export const audit=json('qa/rework/report/dist/audit.json')
export const examples=new Map()
for(const line of audit.lines)for(const view of line.views)examples.set(frames[view.frameIndex].id,view.example)
export const select=state=>frames.find(f=>f.scene===state.scene && f.from===state.line && story.matches(f,state.choices))
export function lead(frame,previous=true,chosen=null) {
 const answers=chosen||examples.get(frame.id)
 const s=story.start()
 let prev,action
 while(s.scene!==frame.scene||s.line!==frame.from) {
  const cue=story.point(s)
  prev={scene:s.scene,line:s.line,choices:{...s.choices},historyLength:s.history.length}
  action=[cue.seat?(frame.scene==='E7'?'exit':'seat'):cue.choice?'choose':'next',answers[cue.choice]]
  assert(story.step(s,...action),frame.id)
  assert(s.screen==='play',frame.id)
 }
 assert.equal(select(s).id,frame.id)
 let save=s
 if(previous&&prev&&action[0]!=='exit'){
  save={screen:'play',scene:prev.scene,line:prev.line,choices:prev.choices,history:s.history.slice(0,prev.historyLength)}
 }else action=null
 assert.deepEqual(story.restore(save),save,frame.id)
 return {save,action,frame}
}
export function storage(items,settings=defaults,profile={read:[],album:{}}){
 const localStorage=[{name:prefix+'profile',value:JSON.stringify({...version,settings,...profile})},...items.map((x,i)=>({name:prefix+'slot:'+(i+1),value:JSON.stringify({...version,...x.save,settings})}))]
 return {cookies:[],origins:[{origin:new URL(url).origin,localStorage}]}
}
export const control=(page,k,v)=>page.locator('[data-action="'+k+'"]'+(v==null?'':'[data-value="'+v+'"]')+':visible').last()
export const tap=async (page,k,v)=>control(page,k,v).click()
export async function enter(page,target,i){
 await tap(page,'slots');await tap(page,'load',i+1)
 const click=async()=>{if(await page.locator('.dialogue.warning').count())await tap(page,'next')}
 if(target.action){
  await click()
  await tap(page,...target.action)
 }
 await click()
 await page.waitForFunction(id=>document.querySelector('.backdrop')?.dataset.asset===id&&document.querySelector('.line'),target.frame.id)
}
export function observe(){
 const paths=new WeakMap(), links=new WeakMap(), raw=Response.prototype.arrayBuffer,decode=AudioContext.prototype.decodeAudioData
 const start=AudioBufferSourceNode.prototype.start,stop=AudioBufferSourceNode.prototype.stop,connect=AudioNode.prototype.connect
 const records=[],loops=[],seen=new WeakMap()
 const qa=window.hear={records,loops,requested:'',chunks:[],capture:false,meter:null,rate:0}
 Response.prototype.arrayBuffer=async function(){const a=await raw.call(this);paths.set(a,this.url.split('/media/').pop());return a}
 AudioContext.prototype.decodeAudioData=async function(b){const path=paths.get(b);const a=await decode.call(this,b);paths.set(a,path);return a}
 AudioNode.prototype.connect=function(to,...args) {
  const value=connect.call(this,to,...args)
  links.set(this,to)
  if (to===this.context.destination&&!qa.meter) {
    const meter=qa.meter=this.context.createScriptProcessor(1024,2,1)
    qa.rate=this.context.sampleRate
    meter.onaudioprocess=e=>{
      const r=qa.current
      if(!r)return
      const block=e.inputBuffer.getChannelData(0)
      let power=0,peak=0
      for(const v of block){peak=Math.max(peak,Math.abs(v));power+=v*v}
      r.samples+=block.length;r.peak=Math.max(peak,r.peak);r.power+=power
      if(qa.capture&&r.asset===qa.requested&&qa.chunks.length<1200)qa.chunks.push(new Float32Array(block))
    }
    connect.call(this,meter);connect.call(meter,to)
  }
  return value
 }
 AudioBufferSourceNode.prototype.start=function(...args) {
  const path=paths.get(this.buffer)
  if(path?.startsWith('voice/')){
   const now=this.context.currentTime,asset=document.querySelector('.backdrop')?.dataset.asset
   const chain=[];let n=links.get(this)
   for(let i=0;n&&i<8;i++,n=links.get(n))chain.push([n.constructor.name,n.gain?.value??null])
   const r={asset,id:path.split('/').at(-1).slice(0,-4),path,chain,when:args[0]||now,now,at:performance.now(),duration:this.buffer.duration,
    text:document.querySelector('.line')?.textContent,playing:this.context.state,overlap:records.some(r=>!r.stop&&!r.end),
    samples:0,power:0,peak:0}
   records.push(r);seen.set(this,r);qa.current=r
   this.addEventListener('ended',()=>{
    r.end=this.context.currentTime;r.wallEnd=performance.now();r.endedAt=document.querySelector('.backdrop')?.dataset.asset
   },{once:true})
  }else if(this.loop)loops.push([path,performance.now()])
  return start.apply(this,args)
 }
 AudioBufferSourceNode.prototype.stop=function(...args){const r=seen.get(this);if(r)r.stop=performance.now();return stop.apply(this,args)}
 qa.spool=()=>{
  const a=new Int16Array(qa.chunks.length*1024)
  let i=0
  for(const chunk of qa.chunks)for(const v of chunk)a[i++]=Math.round(Math.max(-1,Math.min(1,v))*32767)
  const bytes=new Uint8Array(a.buffer)
  let b=''
  for(let i=0;i<bytes.length;i+=12000)b+=String.fromCharCode(...bytes.subarray(i,i+12000))
  qa.capture=false;qa.chunks=[]
  return btoa(b)
 }
}
