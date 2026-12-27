const prefix = 'after-the-bell:v1:'
const version = {schemaVersion:1, contentVersion:'1.0.0'}
const levels = {musicVolume:.62,voiceVolume:1,ambientVolume:.5,sfxVolume:.78}
const defaults = {...levels,volume:.65, muted:false, hints:false, speed:1}

export function validSettings(s) {
  return Object.keys(levels).every(k=>s?.[k]===undefined || (Number.isFinite(s[k]) && s[k]>=0 && s[k]<=1)) && Number.isFinite(s?.volume) && s.volume>=0 && s.volume<=1 &&
    typeof s.muted === 'boolean' && typeof s.hints === 'boolean' && [0,0.5,1,2].includes(s.speed)
}

function validVersion(data) {
  return data?.schemaVersion===version.schemaVersion && data.contentVersion===version.contentVersion && validSettings(data.settings)
}

// Title only needs to know whether to show Continue. Rebuild the full path on load.
export function titleSlots(warn) {
  const slots=[]
  try {
    const store=window.localStorage
    for(let i=0;i<=6;i++) {
      const raw=store.getItem(prefix+'slot:'+i)
      if(raw===null) continue
      try {
        const data=JSON.parse(raw)
        if(!validVersion(data) || !Array.isArray(data.history)) throw Error('incompatible')
        slots[i]=true
      } catch { warn('发现损坏或版本不兼容的旧档，原数据已保留。') }
    }
  } catch { warn('本机存储不可用，进度暂存在内存中。关闭页面后将丢失。') }
  return slots
}

export function openLibrary(story, warn) {
  const protectedKeys = new Set()
  let storage
  const blocked = () => {
    storage = null
    warn('本机存储不可用，进度暂存在内存中。关闭页面后将丢失。')
  }
  try { storage = window.localStorage } catch { blocked() }
  function read(key,parse) {
    let raw
    try { raw = storage?.getItem(prefix+key) } catch { blocked() }
    if (raw == null) return null
    try {
      const data = JSON.parse(raw)
      if (!validVersion(data)) throw Error('version')
      return parse(data)
    } catch {
      protectedKeys.add(key)
      warn('发现损坏或版本不兼容的旧档，原数据已保留。对应位置暂时只在内存保存。')
      return null
    }
  }
  function write(key,data) {
    if (!storage || protectedKeys.has(key)) return false
    try {
      storage.setItem(prefix+key,JSON.stringify({...version,...data}))
      return true
    } catch { blocked(); return false }
  }
  const profile = read('profile',data=>{
    if (!Array.isArray(data.read) || !data.read.every(x=>typeof x==='string')) throw Error('read')
    const album = {}
    for (const [id,c] of Object.entries(data.album)) {
      if (id==='E7' && Object.keys(c).length===0) { album.E7={}; continue }
      if (Object.keys(c).length!==14 || !Object.entries(story.memory).every(([k])=>Object.hasOwn(story.options[k],c[k])) ||
          story.albumId(c)!==id) throw Error('album')
      album[id]=c
    }
    return {settings:{...defaults,...data.settings},read:new Set(data.read),album}
  }) ?? {settings:{...defaults},read:new Set(),album:{}}
  const slots = Array.from({length:7},(_,i)=>read('slot:'+i,data=>{
    if (!Number.isSafeInteger(data.time)) throw Error('date')
    return {...story.restore(data),time:data.time,settings:data.settings}
  }))
  function save(i,state) {
    const slot = {...state,settings:profile.settings,time:Date.now()}
    slots[i] = i===0 ? slot : structuredClone(slot)
    return write('slot:'+i,slot)
  }
  function persist() {
    write('profile',{...profile,read:[...profile.read]})
  }
  return {slots,profile,save,persist}
}