// After the Bell • one finite source per cue, generated only after user input.
let context
const rate = 22050
const lengths = { bell: 2.1, desk: .8, glasses: 1.25, shutter: .31, steps: 2.1, tap: .14, crowd: 3, rain: 3.8 }

function synthesize(id, samples) {
  // Each impact has a short attack, decaying resonance and optional filtered friction.
  function hit(at, duration, level, hz, noise = false, sweep = 0) {
    const start = Math.round(at * rate)
    const end = Math.min(samples.length, start + Math.round(duration * rate))
    let phase = 0, low = 0
    for (let i = start; i < end; i++) {
      const t = (i - start) / rate
      const envelope = Math.min(1, t * 600) * Math.exp(-5 * t / duration)
      const frequency = hz + sweep * t / duration
      phase += 2 * Math.PI * frequency / rate
      low += (Math.random() * 2 - 1 - low) * Math.min(1, frequency / 4500)
      samples[i] += level * envelope * (noise ? low : Math.sin(phase))
    }
  }

  switch (id) {
    case 'bell':
      for (const t of [0, .09, .18, .27, .36, .45, .54, .63]) {
        hit(t, 1.31, .09, 880)
        hit(t, .68, .05, 1961)
        hit(t, .27, .04, 3348)
        hit(t, .044, .11, 4100, true)
      }
      break
    case 'desk':
      for (let i = 0; i < 14; i++) {
        hit(i * .033, .12, .26, 1670, true)
        hit(i * .033, .12, .085, 198 + i * 14, false, 35)
      }
      hit(.48, .28, .32, 121, false, -35)
      hit(.48, .19, .23, 1200, true)
      break
    case 'glasses':
      for (const [t, k] of [[0, 1], [.173, .69], [.29, .39], [.37, .21]]) {
        hit(t, .088, .19 * k, 3600, true)
        hit(t, .54, .12 * k, 2794)
        hit(t, .91, .065 * k, 4612)
        hit(t, .18, .12 * k, 689)
      }
      break
    case 'shutter':
      hit(0, .092, .55, 3700, true)
      hit(.018, .12, .3, 574, false, -210)
      hit(.095, .12, .46, 2300, true)
      hit(.109, .19, .25, 240, false, -91)
      break
    case 'steps':
      for (const [i, t] of [0, .42, .88, 1.32, 1.76].entries()) {
        const k = 1 - i * .17
        hit(t, .24, .35 * k, 122 + i % 2 * 9, false, -34)
        hit(t + .036, .25, .29 * k, 1440, true)
        hit(t + .14, .16, .12 * k, 850, true)
      }
      break
    case 'tap':
      hit(0, .062, .17, 2940, true)
      hit(0, .136, .21, 554, false, -240)
      break
    case 'rain':
      for (let i = 0; i < 109; i++) hit(i * .035, .43, .085, 2750, true)
      for (let i = 0; i < 54; i++) hit(Math.random() * 3.7, .042, .027, 1200 + Math.random() * 2340, false, 531)
      break
    case 'crowd':
      // Overlapping bands of diffuse corridor noise, without recorded voices.
      for (let i = 0; i < 115; i++) {
        const t = Math.random() * 2.87
        hit(t, .67, .111, 522 + Math.random() * 478, true)
        hit(t, .45, .028, 2150, true)
      }
      break
  }
  for (let i = 0; i < samples.length; i++) {
    samples[i] = Math.tanh(samples[i]) * Math.min(1, (samples.length - i) / 1400)
  }
}

// Four independent buses share one master. Slow decodes cannot restart an old cue.
export function createMixer() {
  let master,duck,settings,unlocked=false,visible=true,turn=0,voice=null
  const bus={},loops={},cache=new Map(),activeEffects=new Set(),tails=new Set()
  function ramp(node,value,seconds=.06){
    const now=context.currentTime
    const old=node.gain.value
    node.gain.cancelScheduledValues(now)
    node.gain.setValueAtTime(old,now)
    node.gain.linearRampToValueAtTime(value,now+seconds)
  }
  function init(){
    if(!unlocked || !visible || settings.muted || !settings.volume)return false
    if(!context){
      const Audio=globalThis.AudioContext || globalThis.webkitAudioContext
      if(!Audio)return false
      context=new Audio()
      master=context.createGain()
      master.connect(context.destination)
      duck=context.createGain()
      duck.connect(master)
      for(const key of ['music','ambient','voice','sfx']){
        bus[key]=context.createGain()
        bus[key].connect(key==='music'?duck:master)
      }
      applyLevels()
    }
    if(context.state==='suspended')context.resume().catch(()=>stopAll())
    return true
  }
  function applyLevels(){
    if(!master)return
    ramp(master,settings.muted?0:settings.volume,.025)
    ramp(bus.music,settings.musicVolume*.68)
    ramp(bus.ambient,settings.ambientVolume*.52)
    ramp(bus.voice,settings.voiceVolume)
    ramp(bus.sfx,settings.sfxVolume*.76)
  }
  function buffer(path){
    if(cache.has(path)){
      const hit=cache.get(path)
      cache.delete(path);cache.set(path,hit)
      return hit
    }
    const p=fetch(new URL(path,import.meta.url),{priority:path.startsWith('voice/')?'high':'low'})
      .then(r=>{if(!r.ok)throw Error(path);return r.arrayBuffer()})
      .then(bytes=>context.decodeAudioData(bytes))
      .catch(()=>null)
    cache.set(path,p)
    // Long tracks are streamed through the decoder one at a time. Active nodes own their buffers.
    if(cache.size>8)cache.delete(cache.keys().next().value)
    return p
  }
  function endSource(source) {
    source.onended=null
    source.stop()
    source.disconnect()
  }
  function retire(entry,immediate){
    if(!entry?.source)return
    const {source,gain}=entry
    const release=()=>{source.disconnect();gain.disconnect();tails.delete(entry)}
    if(immediate){endSource(source);release();return}
    tails.add(entry)
    source.onended=release
    ramp(gain,0,.55)
    source.stop(context.currentTime+.57)
    if(tails.size>2)retire(tails.values().next().value,true)
  }
  async function loop(key,path){
    if(loops[key]?.path===path)return
    const old=loops[key]
    const entry=loops[key]={path}
    retire(old,false)
    if(!path)return
    const data=await buffer(path)
    if(!data || loops[key]!==entry || !visible)return
    const gain=entry.gain=context.createGain()
    const source=entry.source=context.createBufferSource()
    source.buffer=data
    source.loop=true
    source.connect(gain)
    gain.connect(bus[key])
    gain.gain.value=0
    ramp(gain,1,.7)
    source.start()
  }
  function stopVoice(){
    if(!voice)return
    const prior=voice
    voice=null
    if(prior.source)endSource(prior.source)
    if(duck)ramp(duck,1,.28)
    document.documentElement.dataset.voice='idle'
    prior.resolve()
  }
  function stopLine(){
    turn++
    stopVoice()
    for(const fx of activeEffects)endSource(fx)
    activeEffects.clear()
  }
  function stopAll(){
    stopLine()
    for(const key of ['music','ambient']){
      retire(loops[key],true)
      delete loops[key]
    }
    for(const item of tails)retire(item,true)
  }
  async function effect(id,token){
    if(!id || id==='none'|| !settings.sfxVolume)return
    let data
    if(Object.hasOwn(lengths,id)){
      data=context.createBuffer(1,Math.ceil(rate*lengths[id]),rate)
      synthesize(id,data.getChannelData(0))
    }else data=await buffer('audio/'+id+'.mp3')
    if(!data || token!==turn)return
    const source=context.createBufferSource()
    source.buffer=data
    source.connect(bus.sfx)
    activeEffects.add(source)
    source.onended=()=>{source.disconnect();activeEffects.delete(source)}
    source.start()
  }
  function update(next,shot,allow=false){
    settings=next
    unlocked ||= allow
    applyLevels()
    if(!init()){stopAll();return}
    if(!settings.voiceVolume)stopVoice()
    loop('music',shot.music==='00'||!settings.musicVolume?null:'music/'+shot.music+'.mp3')
    loop('ambient',shot.ambient==='none'||!settings.ambientVolume?null:'audio/'+shot.ambient+'.mp3')
  }
  function line(shot,restored,warning){
    stopLine()
    const token=turn
    let begun=false
    if(!restored && !warning && init())effect(shot.sfx,token)
    const canSpeak=shot.voice && !restored && init() && settings.voiceVolume
    const voiceDone=canSpeak?new Promise(resolve=>{
      voice={resolve}
      document.documentElement.dataset.voice='pending'
    }):Promise.resolve()
    const textReady=async ({fast}={})=>{
      if(begun || turn!==token)return
      begun=true
      if(fast || !init())return stopVoice()
      if(warning && !restored)effect(shot.sfx,token)
      const job=voice
      if(!job || !canSpeak)return
      const data=await buffer(shot.voice.replace(/^\.\/media\//,''))
      if(voice!==job || turn!==token)return
      if(!data || context.state!=='running')return stopVoice()
      ramp(duck,.33,.08)
      const src=job.source=context.createBufferSource()
      src.buffer=data
      src.connect(bus.voice)
      src.onended=()=>{if(voice===job)stopVoice()}
      document.documentElement.dataset.voice='speaking'
      src.start()
    }
    return {voiceDone,textReady,stopVoice}
  }
  function suspend(){ visible=false;stopAll() }
  function resume(){ visible=true }
  return {update,line,stopAll,suspend,resume}
}
