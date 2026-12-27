import {createStory} from './story.js'
import {openLibrary, validSettings} from './storage.js'
import {render} from '../ui/index.js'
import * as sound from '../media/sound.js'
import {illustrations} from './illustrations.js'

async function json(path) {
  const r = await fetch(path)
  if (!r.ok || !r.headers.get('content-type')?.includes('json')) throw Error(path)
  return r.json()
}

export async function boot(root) {
  const [spec,shots,...years] = await Promise.all([
    json('./contract.json'), json('./illustrations.json').catch(()=>[]),
    ...[1,2,3].map(y=>json('./story/y'+y+'/scenes.json'))
  ])
  const story = createStory(years.flat(),spec)
  const selectArt=illustrations(shots,story.matches)
  let art, frame, stopAmbient, ambientKey
  let state, stopSound, notice='', replay=false, read=false
  const warn = text => { notice=text }
  const {slots,profile,save,persist} = openLibrary(story,warn)
  const canExit = () => Boolean(profile.album.E1 && ['E2','E3','E4','E5','E6'].some(id=>profile.album[id]))
  const current = () => state ? story.point(state) : {}
  const readKey = () => state.scene+'.'+state.line
  function pause() {
    stopSound?.()
    stopSound=null
  }
  function syncAudio() {
    const {volume,muted}=profile.settings
    const quiet=!state || state.screen!=='play' || muted || !volume || document.hidden ||
      current().choice==='D06' || (state.scene==='C08' && state.line>=33 && state.line<=37)
    const bg=state && story.background(state).split('/').pop().split('.')[0]
    const key=quiet?'':[state.scene,bg,volume].join('/')
    if (key===ambientKey) return
    stopAmbient?.(quiet)
    stopAmbient=null
    ambientKey=key
    if (!quiet) {
      try { stopAmbient=sound.ambience(state.scene,bg,volume) }
      catch { warn('环境声暂时不可用，可继续阅读。') }
    }
  }
  function autosave() {
    if (state && !replay) save(0,state)
  }
  function draw() {
    const line = current()
    const album = ['E1','E2','E3','E4','E5','E6','E7']
    if (profile.album['E1-alt']) album.splice(1,0,'E1-alt')
    render(root,{
      screen:state?.screen ?? 'title', line,
      scene:state ? {id:state.scene,lineIndex:state.line,title:story.byId.get(state.scene).title} : {},
      art, frame, bg:state ? story.background(state) : './sunset.png',
      choices:Object.entries(spec.choices[line.choice] ?? {}).map(([id,label])=>({id,label,memory:story.memory[line.choice]===id})),
      settings:profile.settings,read,notice,replay,canExit:canExit(),
      original:!!state && story.original(state.choices),
      slots:slots.map(s=>s && ({scene:s.scene,title:story.byId.get(s.scene).title,time:s.time,
        preview:story.point(s).warning || story.point(s).text})),
      history:state?.history.map((row,index)=>{
        const past = story.point(row)
        const answer = past.choice && spec.choices[past.choice][state.choices[past.choice]]
        return {index,scene:row.scene,title:story.byId.get(row.scene).title,who:row.skipped?'':past.who,
          text:row.skipped?'已跳过相关段落':past.text+(answer?'　› '+answer:'')}
      }) ?? [],
      album:album.map(id=>({id,title:story.byId.get(id.slice(0,2)).title,unlocked:!!profile.album[id],original:id==='E1'}))
    },act)
  }
  function enter() {
    pause()
    if (state) {
      read=profile.read.has(readKey())
      const {sfx}=current()
      const {volume,muted}=profile.settings
      if (state.screen==='play' && sfx && !muted && volume && !document.hidden) {
        try { stopSound=sound.play(sfx,volume) } catch { warn('声音暂时不可用，可继续阅读。') }
      }
      if (state.screen==='credits' && !replay) {
        const id=state.scene==='E7'?'E7':story.albumId(state.choices)
        profile.album[id]={...state.choices}
        persist()
      }
      autosave()
    }
    syncAudio()
    frame=null
    art=selectArt(state,path=>{ art=path; draw() },shot=>{ frame=shot })
    if(state && !frame) art='./sunset.png'
    draw()
  }
  function act(action,value) {
    notice=''
    switch (action) {
      case 'start': replay=false; state=story.start(); break
      case 'title': autosave(); state=null; replay=false; break
      case 'settings': {
        const settings={...profile.settings,...value}
        if (!validSettings(settings)) return
        if (settings.muted || settings.volume!==profile.settings.volume) pause()
        profile.settings=settings
        syncAudio()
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
    enter()
  }
  function background() { pause(); stopAmbient?.(true); stopAmbient=null; ambientKey=''; autosave() }
  window.addEventListener('pagehide',background)
  document.addEventListener('visibilitychange',()=>{ if (document.hidden) background(); else syncAudio() })
  draw()
}