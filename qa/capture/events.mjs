import { chromium } from 'playwright'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import { readScenes, routes, project } from '../routes.mjs'
import { createStory } from '../../dist/engine/story.js'
import spec from '../../dist/contract.json' with {type:'json'}

const [dir, url='http://127.0.0.1:4174/', ...requested] = process.argv.slice(2)
assert(dir, 'node qa/capture/events.mjs OUTPUT [URL [bed xu qiao duty truth birthday | street | camp | smoke | choice]]')
const events = {
  bed:['C02',4,11], xu:['C01',0,31], qiao:['C07',0,22],
  duty:['C04',0,38], truth:['C08',8,58], birthday:['C13',0,71],
  dispute:['C02',12,33], office:['C05',12,37], othermath:['C06',44,55], teacher:['C09',0,14],
  stairs:['C09',15,42], classroom:['C09',37,55], monitor:['C10',46,72], dinner:['C13',8,71],
  street:['C06',17,38], camp:['C02',0,44], smoke:['C02',4,6], choice:['C08',33,38]
}
const list = requested.length ? requested : ['bed','xu','qiao','duty','truth','birthday']
for (const name of list) assert(Object.hasOwn(events,name),name)
const scenes = await readScenes('dist')
const story = createStory(Object.values(scenes),spec)
const path = project(scenes,routes.E1)
const viewport = {width:1280,height:720}
const raw = resolve(dir,'raw')
mkdirSync(raw,{recursive:true})

// Materialize exactly one manual save from a legal playthrough, one cue before the take.
function setup(name) {
  const [scene,start,end] = events[name]
  const first = path.findIndex(p=>p.scene===scene && p.line===start)
  const last = path.findIndex(p=>p.scene===scene && p.line===end)
  assert(first>0 && last>=first)
  const s = story.start()
  for (const {cue} of path.slice(0,first-1)) {
    assert(story.step(s,cue.seat?'seat':cue.choice?'choose':'next',routes.E1[cue.choice]))
  }
  assert.deepEqual(story.restore(s),s)
  const save = {...s,time:Date.now(),schemaVersion:1,contentVersion:'1.0.0',
    settings:{volume:.65,musicVolume:.62,voiceVolume:1,ambientVolume:.5,sfxVolume:.78,muted:false,hints:false,speed:1}}
  return {save,trail:path.slice(first-1,last+1)}
}

// Tee only final Web Audio connections. Leave the original graph and volume intact.
function installTap() {
  const connect = AudioNode.prototype.connect
  const disconnect = AudioNode.prototype.disconnect
  const tap = window.captureTap = {chunks:[],playing:new Set(),starts:0}
  AudioNode.prototype.connect = function(dest,...args) {
    const result = connect.call(this,dest,...args)
    if (dest===this.context.destination && this.context instanceof AudioContext) {
      if (!tap.bus) tap.bus=this.context.createMediaStreamDestination()
      if (tap.bus.context!==this.context) tap.multiple=true
      else connect.call(this,tap.bus,...args)
    }
    return result
  }
  AudioNode.prototype.disconnect = function(...args) {
    const result=disconnect.apply(this,args)
    if (tap.bus && args[0]===this.context.destination) disconnect.call(this,tap.bus,...args.slice(1))
    return result
  }
  const start = AudioBufferSourceNode.prototype.start
  AudioBufferSourceNode.prototype.start = function(...args) {
    start.apply(this,args)
    if (!this.loop) {
      tap.starts++
      tap.playing.add(this)
      this.addEventListener('ended',()=>tap.playing.delete(this),{once:true})
    }
  }
}

async function read(page,p,log,lead) {
  await page.waitForFunction(({scene,line})=>{
    const s=JSON.parse(localStorage.getItem('after-the-bell:v1:slot:0'))
    return s?.scene===scene && s.line===line && document.querySelector('.line,.dialogue.warning')
  },{scene:p.scene,line:p.line})
  const warning=page.locator('.dialogue.warning [data-action=next]')
  if (await warning.count()) {
    await page.waitForTimeout(1800)
    await warning.click()
  }
  await page.locator('.line:not([aria-busy=true])').waitFor()
  const text=await page.locator('.line').innerText()
  assert(text.trim())
  const stamp=await page.evaluate(()=>({time:Date.now(),voice:document.documentElement.dataset.voice,
    sources:window.captureTap.starts}))
  log.push({scene:p.scene,line:p.line,text,...stamp,choice:p.cue.choice,answer:routes.E1[p.cue.choice]})
  const delay=p.cue.choice ? 2650 : Math.max(1050,550+text.length*59)
  await page.waitForTimeout(lead?450:delay)
  await page.waitForFunction(()=>{
    const voice=document.documentElement.dataset.voice
    return voice===undefined ? !window.captureTap.playing.size : voice==='idle'
  })
  await page.waitForTimeout(260)
}

function probe(file) {
  return JSON.parse(execFileSync('ffprobe',['-v','error','-show_format','-show_streams','-of','json',file],{encoding:'utf8'}))
}

function mux(name,report) {
  const video=resolve(raw,name+'.webm'), audio=resolve(raw,name+'.opus.webm'), output=resolve(dir,name+'.mp4')
  const info=probe(video)
  // Playwright writes frame PTS relative to recorder creation, clamped at zero.
  // Its VP9 encoder rebases to the first input PTS. Both clocks are epoch ms.
  const origin=Math.max(Date.parse(info.format.tags.creation_time),report.firstFrame)
  const trim=(report.audioStart-origin)/1000
  assert(Number.isFinite(trim) && trim>=0)
  report.trim=trim
  const duration=(report.audioEnd-report.audioStart)/1000
  report.duration=duration
  report.videoDuration=Number(info.format.duration)
  const stats=spawnSync('ffmpeg',['-y','-hide_banner','-nostats','-ss',String(trim),'-i',video,'-i',audio,
    '-map','0:v:0','-map','1:a:0','-t',String(duration),'-c:v','libx264','-preset','veryfast','-crf','16',
    '-pix_fmt','yuv420p','-fps_mode','passthrough','-af','aresample=async=1000:first_pts=0,volumedetect',
    '-c:a','aac','-b:a','192k','-movflags','+faststart','-loglevel','info','-progress','pipe:1',output],
    {encoding:'utf8',stdio:['ignore','pipe','pipe']})
  assert.equal(stats.status,0,stats.stderr)
  report.peakDb=Number(stats.stderr.match(/max_volume: ([-.0-9]+) dB/)?.[1])
  assert(report.peakDb>-90,'No audible signal in captured mix')
  const tracks=probe(output).streams
  report.tracks=tracks.map(({codec_name,duration,width,height,sample_rate})=>({codec_name,duration,width,height,sample_rate}))
  assert.deepEqual(tracks.map(t=>t.codec_name),['h264','aac'])
  for(const t of tracks) assert(Math.abs(Number(t.duration)-duration)<.25,JSON.stringify(report.tracks))
}

async function take(browser,name) {
  const {save,trail}=setup(name)
  console.log('Recording',name,trail.length-1,'lines')
  const context=await browser.newContext({viewport,storageState:{cookies:[],origins:[{origin:new URL(url).origin,
    localStorage:[{name:'after-the-bell:v1:slot:1',value:JSON.stringify(save)}]}]}})
  const page=await context.newPage()
  page.setDefaultTimeout(30000)
  const report={name,url,browser:browser.version(),viewport,lines:[],errors:[],frames:0}
  page.on('pageerror',e=>report.errors.push(e.message))
  page.on('response',r=>{if(r.status()>=400)report.errors.push([r.status(),r.url()])})
  try {
    await page.addInitScript(installTap)
    await page.goto(url)
    await page.locator('[data-action=slots]').click()
    await page.screencast.start({path:resolve(raw,name+'.webm'),size:viewport,quality:95,fps:30,
      onFrame:({timestamp})=>{report.firstFrame??=timestamp; report.lastFrame=timestamp; report.frames++}})
    await page.locator('[data-action=load][data-value="1"]').click()
    await read(page,trail[0],report.lines,true)
    await page.waitForFunction(()=>window.captureTap.bus?.context.state==='running')
    report.audioStart=await page.evaluate(()=>{
      const tap=window.captureTap
      // Keep the recorder clock running when the game intentionally disconnects all sources.
      tap.silence=tap.bus.context.createConstantSource()
      tap.silence.offset.value=0
      tap.silence.connect(tap.bus)
      tap.silence.start()
      tap.recorder=new MediaRecorder(tap.bus.stream,{mimeType:'audio/webm;codecs=opus',audioBitsPerSecond:192000})
      tap.recorder.ondataavailable=e=>tap.chunks.push(e.data)
      tap.recorder.start(1000)
      return Date.now()
    })
    for(let i=1;i<trail.length;i++){
      const {cue}=trail[i-1]
      const selector=cue.seat?'[data-action=seat]':cue.choice?'[data-action=choose][data-value="'+routes.E1[cue.choice]+'"]':'.advance'
      await page.locator(selector).click()
      await read(page,trail[i],report.lines,false)
    }
    await page.waitForTimeout(1000)
    report.audioEnd=await page.evaluate(()=>{
      const tap=window.captureTap
      if(tap.multiple)throw Error('Multiple AudioContexts detected')
      tap.done=new Promise(resolve=>tap.recorder.onstop=()=>resolve(new Blob(tap.chunks)))
      tap.recorder.stop()
      tap.silence.stop()
      return Date.now()
    })
    await page.screencast.stop()
    const bytes=await page.evaluate(async()=>{
      const blob=await window.captureTap.done
      const reader=new FileReader()
      return new Promise((resolve,reject)=>{
        reader.onload=()=>resolve(reader.result.split(',')[1])
        reader.onerror=()=>reject(reader.error)
        reader.readAsDataURL(blob)
      })
    })
    writeFileSync(resolve(raw,name+'.opus.webm'),Buffer.from(bytes,'base64'))
    assert(report.frames>2)
    mux(name,report)
    assert.deepEqual(report.errors,[])
    report.pass=true
    console.log(name,report.duration,'s',report.frames,'browser frames',report.lines.length-1,'lines')
  }catch(error){
    report.failure=error.message
    throw error
  }finally{
    writeFileSync(resolve(dir,name+'.json'),JSON.stringify(report,null,2))
    await context.close()
  }
}

const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,ignoreDefaultArgs:['--mute-audio']})
try {
  for (const name of list) {
    try {await take(browser,name)}
    catch(error) {console.error(name,error); process.exitCode=1}
  }
}
finally {await browser.close()}
