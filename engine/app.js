import {createStory} from './story.js'
import {openLibrary, validSettings} from './storage.js'
import {render} from '../ui/index.js'
import {createMixer} from '../media/sound.js'
import {illustrations} from './illustrations.js'

export function boot(root,action,value,audio,spec,shots,...years) {
  const story = createStory(years.flat(),spec)
  // Keep the original D04 save keys. At this point Lin wants his paper back.
  const labels = {...spec.choices, D04:{strike:'自己喊他还纸', ask:'请同学喊班主任'}}
  const selectArt=illustrations(shots,story.matches)
  const mixer=createMixer(audio)
  const titleSound={music:'01',ambient:'none'}
  const creditsSound={music:'10',ambient:'none'}
  const soundScene=()=>!state?titleSound:state.screen==='credits'?creditsSound:frame.shot
  const frameMap=Map.groupBy(shots,item=>item.scene+'.'+item.from)
  const lookup=(row,choices)=>frameMap.get(row.scene+'.'+row.line)?.find(f=>story.matches(f,choices))?.shot
  function upcoming(){
    const result=[]
    const line=current()
    if(line.choice || line.seat)return result
    const next={...state,history:[]}
    for(let i=0;i<5 && story.step(next,'next');i++){
      if(next.screen==='credits'){result.push(creditsSound);break}
      const cue=story.point(next)
      if(cue.warning && cue.warning!==line.warning)break
      result.push(lookup(next,state.choices))
      if(cue.choice || cue.seat)break
    }
    return result
  }
  let art, frame, restored=false, cues={}, replyGap=0
  let state, notice='', replay=false, read=false
  const warn = text => { notice=text }
  const {slots,profile,save,persist} = openLibrary(story,warn)
  const canExit = () => Boolean(profile.album.E1 && ['E2','E3','E4','E5','E6'].some(id=>profile.album[id]))
  const current = () => state ? story.point(state) : {}
  const readKey = () => state.scene+'.'+state.line
  function autosave() {
    if (state && !replay) save(0,state)
  }
  function draw() {
    const line = current()
    const shot=frame?.shot
    const album = ['E1','E2','E3','E4','E5','E6','E7']
    if (profile.album['E1-alt']) album.splice(1,0,'E1-alt')
    return render(root,{
      screen:state?.screen ?? 'title', line:shot?.rewrite?{...line,text:shot.rewrite}:line,
      shot,actors:frame?.actors,restored,...cues,
      voiceName:[...new Set([line.who||shot?.spoken,shot?.reply?.spoken].filter(Boolean))].join('、'), replyGap,
      scene:state ? {id:state.scene,lineIndex:state.line,title:story.byId.get(state.scene).title} : {},
      art, frame, bg:state ? story.background(state) : './sunset.webp',
      choices:Object.entries(labels[line.choice] ?? {}).map(([id,label])=>({id,label,memory:story.memory[line.choice]===id})),
      settings:profile.settings,read,notice,replay,canExit:canExit(),
      original:!!state && story.original(state.choices),
      slots:slots.map(s=>s && ({scene:s.scene,title:story.byId.get(s.scene).title,time:s.time,
        preview:s.scene==='C14' ? '毕业聚餐' : story.point(s).warning || story.point(s).text})),
      history:state?.history.map((row,index)=>{
        const past = story.point(row)
        const shown=lookup(row,state.choices)
        const answer = past.choice && labels[past.choice][state.choices[past.choice]]
        return {index,mode:shown?.mode,scene:row.scene,title:story.byId.get(row.scene).title,who:row.skipped?'':past.who,
          text:row.skipped?'已跳过相关段落':(shown?.rewrite||past.text)+(answer?'　› '+answer:'')}
      }) ?? [],
      album:album.map(id=>({id,title:story.byId.get(id.slice(0,2)).title,unlocked:!!profile.album[id],original:id==='E1'}))
    },act)
  }
  function enter(resume=false) {
    restored=resume
    if (state) {
      read=profile.read.has(readKey())
      if (state.screen==='credits' && !replay) {
        const id=state.scene==='E7'?'E7':story.albumId(state.choices)
        profile.album[id]={...state.choices}
        persist()
      }
      autosave()
    }
    frame=null
    art=selectArt(state,path=>{ art=path; draw() },shot=>{ frame=shot })
    if(state && !frame)throw Error('未配置当前演出')
    mixer.update(profile.settings,soundScene(),true)
    if(state?.screen==='play'){
      const following=upcoming()
      replyGap=Math.max(50,(following[0]?.gap??300)-150)
      cues=mixer.line(frame.shot,restored,current().warning,following)
    }
    else {mixer.stopLine();cues={}}
    draw()
  }
  function act(action,value) {
    notice=''
    switch (action) {
      case 'start': replay=false; state=story.start(); break
      case 'title': autosave(); state=null; replay=false; break
      case 'settings': {
        const before=profile.settings
        const settings={...before,...value}
        if (!validSettings(settings)) return
        profile.settings=settings
        mixer.update(settings,soundScene(),true)
        const audible=s=>!s.muted&&s.volume>0&&s.voiceVolume>0
        if(state?.screen==='play'&&frame.shot.voice&&!audible(before)&&audible(settings)){
          cues=mixer.line(frame.shot,true,current().warning,upcoming())
        }
        persist()
        autosave()
        return draw()
      }
      case 'load': {
        if (!slots[value]) return
        state=structuredClone(slots[value])
        replay=false
        break
      }
      case 'save':
        if (!replay && state?.screen==='play' && Number.isInteger(value) && value>=1 && value<=6) {
          const ok=save(value,state)
          if (!notice) warn(ok?'已保存至手动档 '+value:'已暂存至内存档 '+value)
        }
        return draw()
      case 'back':
        if (replay || !state || !story.rewind(state,value)) return
        break
      case 'replay':
        if (!Object.hasOwn(profile.album,value)) return
        replay=true
        state=story.start(value.slice(0,2),profile.album[value])
        break
      case 'voice': {
        if(state?.screen!=='play' || !frame.shot.voice)return
        cues=mixer.line(frame.shot,true,false)
        return draw()
      }
      case 'dismiss': return draw()
      default: {
        if (!state || (action==='exit' && !canExit())) return
        const key=readKey()
        if (!story.step(state,action,value)) return
        if (action!=='skipWarning' && !profile.read.has(key)) {
          profile.read.add(key)
          persist()
        }
      }
    }
    enter(action==='back'||action==='load')
  }
  function background() { mixer.suspend(); autosave() }
  root.addEventListener('pointerdown',mixer.wake,{passive:true})
  window.addEventListener('keydown',mixer.wake)
  window.addEventListener('pagehide',background)
  window.addEventListener('pageshow',event=>{if(event.persisted)mixer.resume()})
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)background()
    else mixer.resume()
  })
  if(action==='settings' || action==='album' || action==='slots')mixer.update(profile.settings,titleSound,true)
  const dispatch=draw()
  if (action) dispatch(action,value)
}