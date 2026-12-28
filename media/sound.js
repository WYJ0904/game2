// Audio belongs to a single game instance. Tracks keep their playhead across
// lines. A change of play state invalidates only the current foreground cues.
const voicePath = shot => shot?.voice?.replace(/^\.\/media\//, '')
const fxPath = shot => shot?.sfx && shot.sfx !== 'none' ? 'audio/'+shot.sfx+'.mp3' : null
const musicPath = shot => shot?.music && shot.music !== '00' ? 'music/'+shot.music+'.mp3' : null
const roomPath = shot => shot?.ambient && shot.ambient !== 'none' ? 'audio/'+shot.ambient+'.mp3' : null

export function createMixer(initialContext) {
  let context=initialContext, master, duck, settings, scene, unlocked=false, visible=true
  let voice, effect, current, fadeEnd=0, waking=false
  const music={}, ambient={}, bus={}, buffers=new Map(), requests=new Map()
  const budget=64*1024*1024
  let memory=0
  const enabled=()=>unlocked && settings && !settings.muted && settings.volume>0
  const valid=()=>enabled() && visible && master
  const voiceFlag=status=>{document.documentElement.dataset.voice=status}

  function adjust(node,value,span=.05) {
    const {gain}=node, now=context.currentTime
    if(span===0){gain.value=value;return}
    const previous=gain.value
    gain.cancelScheduledValues(now)
    gain.setValueAtTime(previous,now)
    gain.linearRampToValueAtTime(value,now+span)
  }
  function levels(initial=false) {
    const delay=initial?0:.055
    adjust(master,enabled()?settings.volume:0,initial?0:.024)
    adjust(bus.music,settings.musicVolume*.68,delay)
    adjust(bus.ambient,settings.ambientVolume*.42,delay)
    adjust(bus.voice,settings.voiceVolume,delay)
    adjust(bus.sfx,settings.sfxVolume*.6,delay)
  }
  function wake() {
    if(!valid() || waking || !['suspended','interrupted'].includes(context.state))return
    waking=true
    context.resume().catch(()=>{ /* An interaction may still be required. */ }).finally(()=>{
      waking=false
      if(!visible && context.state==='running')pauseClock()
    })
  }
  function init() {
    if(!enabled()||!visible)return false
    if(!master){
      const Audio=globalThis.AudioContext||globalThis.webkitAudioContext
      if(!context&&!Audio)return false
      try {context??=new Audio()} catch {return false}
      master=context.createGain()
      master.connect(context.destination)
      duck=context.createGain()
      duck.connect(master)
      for(const key of ['music','ambient','voice','sfx']){
        bus[key]=context.createGain()
        bus[key].connect(key==='music'?duck:master)
      }
      levels(true)
      context.addEventListener('statechange',()=>{
        if(context.state==='running'){
          if(!visible)pauseClock()
          else startVoice()
        }
      })
    }
    wake()
    return true
  }

  // Only successful decoded buffers enter the LRU. An expired request cannot
  // poison the cache or make the next visit reuse a rejected promise.
  function buffer(path,priority='auto') {
    const hit=buffers.get(path)
    if(hit){
      buffers.delete(path)
      buffers.set(path,hit)
      return Promise.resolve(hit)
    }
    if(requests.has(path))return requests.get(path)
    const controller=new AbortController()
    let timer
    const deadline=new Promise((_,reject)=>{
      timer=setTimeout(()=>{controller.abort();reject(Error('timeout'))},path.startsWith('music/')?10000:3500)
    })
    const download=async()=>{
      const response=await fetch(new URL(path,import.meta.url),{
        priority,signal:controller.signal,
        // Earlier builds used the same cue names for different recordings.
        cache:path.startsWith('voice/')?'no-cache':'default'
      })
      if(!response.ok)throw Error('HTTP '+response.status)
      return context.decodeAudioData(await response.arrayBuffer())
    }
    const pending=Promise.race([download(),deadline]).then(data=>{
      const bytes=data.length*data.numberOfChannels*4
      if(bytes>budget)return data
      while(memory+bytes>budget && buffers.size){
        const oldest=buffers.keys().next().value,old=buffers.get(oldest)
        buffers.delete(oldest)
        memory-=old.length*old.numberOfChannels*4
      }
      memory+=bytes
      buffers.set(path,data)
      return data
    }).catch(()=>null).finally(()=>{
      clearTimeout(timer)
      requests.delete(path)
    })
    requests.set(path,pending)
    return pending
  }

  function source(data,channel,gainValue) {
    const node=context.createBufferSource(),gain=context.createGain()
    node.buffer=data
    gain.gain.value=gainValue
    // A 24 ms delay holds the last samples while the source stops immediately.
    // Fade that tail downstream, before the next voice reaches the output.
    const delay=channel===bus.voice?context.createDelay(.1):null
    if(delay){
      delay.delayTime.value=.024
      node.connect(delay)
      delay.connect(gain)
    }else node.connect(gain)
    gain.connect(channel)
    node.onended=()=>{node.disconnect();delay?.disconnect();gain.disconnect()}
    return {node,gain}
  }
  function release(entry,span) {
    if(!entry)return
    adjust(entry.gain,0,span)
    entry.node.stop(context.currentTime+span+.004)
  }
  // The old track remains connected until the replacement has decoded.
  // A later request invalidates both the pending decode and its retry timer.
  function track(slot,key,path) {
    if(slot.wanted===path && (slot.active?.path===path||slot.pending||slot.timer))return
    clearTimeout(slot.timer)
    slot.wanted=path
    slot.pending=null
    slot.timer=null
    if(!path){
      release(slot.active,.48)
      slot.active=null
      return
    }
    if(slot.active?.path===path)return
    const job=slot.pending={}
    async function load(attempt) {
      const data=await buffer(path)
      if(slot.pending!==job)return
      if(!valid()){slot.pending=null;return}
      if(!data){
        if(attempt<3)slot.timer=setTimeout(()=>load(attempt+1),[240,950,2600][attempt])
        else {slot.pending=null;slot.timer=null}
        return
      }
      slot.pending=null
      slot.timer=null
      const next=source(data,bus[key],0)
      next.path=path
      next.node.loop=true
      next.node.start()
      const span=key==='music'?1.15:.72
      adjust(next.gain,1,slot.active?span:.44)
      release(slot.active,span)
      slot.active=next
    }
    load(0)
  }
  function stopVoice() {
    if(!voice)return
    const old=voice
    voice=null
    clearTimeout(old.timer)
    if(old.output){
      old.output.node.onended=null
      old.output.node.stop()
      adjust(old.output.gain,0,.014)
      setTimeout(old.cleanup,48)
      fadeEnd=context.currentTime+.02
    }
    if(duck)adjust(duck,1,.26)
    voiceFlag('idle')
    old.first?.()
    old.resolve()
  }
  function startReply(job) {
    if(voice!==job || !job.shown || !job.waiting)return
    const path=job.waiting
    job.waiting=null
    job.timer=setTimeout(()=>{if(voice===job)speak(job,path)},120)
  }
  function finishTake(job) {
    if(voice!==job)return
    job.output=null
    job.data=null
    if(!job.reply){
      stopVoice()
      if(job.failed)voiceFlag('failed')
      return
    }
    // Both dialogue parts share the cancellation ticket and auto-advance gate.
    job.waiting=job.reply
    job.reply=null
    job.first()
    voiceFlag('pending')
    startReply(job)
  }
  function startVoice() {
    const job=voice
    if(!job?.data || job.output || !valid() || context.state!=='running')return
    const output=job.output=source(job.data,bus.voice,0)
    const when=Math.max(context.currentTime,fadeEnd)
    const end=when+.024+job.data.duration
    const envelope=output.gain.gain
    envelope.setValueAtTime(0,when)
    envelope.linearRampToValueAtTime(1,when+.006)
    envelope.setValueAtTime(1,Math.max(when+.006,end-.016))
    envelope.linearRampToValueAtTime(0,end)
    adjust(duck,.44,.09)
    job.cleanup=output.node.onended
    output.node.onended=()=>{
      job.timer=setTimeout(()=>{
        job.cleanup()
        finishTake(job)
      },32)
    }
    voiceFlag('speaking')
    output.node.start(when)
  }
  async function speak(job,path,attempt=0) {
    const data=await buffer(path,'high')
    if(voice!==job)return
    if(!data){
      if(attempt<2){job.timer=setTimeout(()=>speak(job,path,attempt+1),attempt?480:140);return}
      job.failed=true
      finishTake(job)
      return
    }
    job.data=data
    wake()
    startVoice()
  }
  function stopEffect() {
    if(effect){
      release(effect,.026)
      effect=null
    }
  }
  async function playEffect(shot,ticket) {
    const path=fxPath(shot)
    if(!path || !settings.sfxVolume)return
    const now=performance.now()
    const data=await buffer(path,'high')
    // Drop stale foley. For example a late paper rustle over a different shot.
    if(!data||ticket!==current||!valid()||!settings.sfxVolume||performance.now()-now>650)return
    stopEffect()
    const sound=effect=source(data,bus.sfx,shot.sfxLevel??1)
    const done=sound.node.onended
    sound.node.onended=()=>{done();if(effect===sound)effect=null}
    sound.node.start()
  }
  function stopLine() {
    current=null
    stopVoice()
    stopEffect()
    voiceFlag('idle')
  }
  function stopAll() {
    stopLine()
    track(music,'music',null)
    track(ambient,'ambient',null)
  }
  function update(next,shot,allow=false) {
    const change=settings!==next, old=scene
    settings=next
    scene=shot
    unlocked ||= allow
    if(master&&change)levels()
    if(!enabled()){stopAll();return}
    if(!init())return
    if(!next.voiceVolume)stopVoice()
    if(!next.sfxVolume)stopEffect()
    if(change||old?.scoreLevel!==shot.scoreLevel)adjust(bus.music,next.musicVolume*.68*(shot.scoreLevel??1),.45)
    if(change||old?.roomLevel!==shot.roomLevel)adjust(bus.ambient,next.ambientVolume*.42*(shot.roomLevel??1),.45)
    track(music,'music',next.musicVolume?musicPath(shot):null)
    track(ambient,'ambient',next.ambientVolume?roomPath(shot):null)
  }
  function warm(shots) {
    if(!valid() || globalThis.navigator?.connection?.saveData)return
    const paths=new Set()
    let nextTrack=false,voices=0
    for(const [i,shot] of shots.entries()){
      const spoken=voicePath(shot),fx=fxPath(shot),bgm=musicPath(shot),room=roomPath(shot)
      if(spoken&&settings.voiceVolume&&voices<2){paths.add(spoken);voices++}
      if(i<2&&fx&&settings.sfxVolume)paths.add(fx)
      if(i<2&&bgm&&settings.musicVolume&&bgm!==music.wanted&&!nextTrack){
        paths.add(bgm)
        nextTrack=true
      }
      if(i===0&&room&&settings.ambientVolume&&room!==ambient.wanted)paths.add(room)
    }
    for(const path of paths)buffer(path,path.startsWith('voice/')?'high':'low')
  }
  function line(shot,restored,warning,upcoming=[]) {
    stopLine()
    const ticket=current={}
    let begun=false
    const path=voicePath(shot), reply=voicePath(shot.reply)
    const audible=path&&enabled()&&master&&settings.voiceVolume
    let first
    const firstDone=audible&&reply?new Promise(resolve=>{first=resolve}):Promise.resolve()
    const voiceDone=audible?new Promise(resolve=>{
      voice={resolve,first,reply}
      voiceFlag('pending')
      if(!warning&&visible)buffer(path,'high')
    }):Promise.resolve()
    function showReply(){
      if(ticket!==current||!voice||!reply)return
      voice.shown=true
      startReply(voice)
    }
    function begin({fast=false}={}) {
      if(begun || ticket!==current)return
      begun=true
      if(fast || !init()){stopVoice();return}
      if(voice){
        speak(voice,path)
        if(reply)buffer(reply,'high')
      }
      if(!restored)playEffect(shot,ticket)
      warm(upcoming)
    }
    return {voiceDone,firstDone,showReply,begin,stopVoice:stopLine}
  }
  function pauseClock() {
    if(context?.state==='running')context.suspend().catch(()=>{if(!visible)stopAll()})
  }
  function suspend(){
    visible=false
    stopEffect()
    pauseClock()
  }
  function resume(){
    visible=true
    if(scene)update(settings,scene)
    startVoice()
  }
  return {update,line,stopLine,stopAll,suspend,resume,wake}
}
