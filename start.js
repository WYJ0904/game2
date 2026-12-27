import {render} from './ui/index.js'
import {titleSlots} from './engine/storage.js'

const root = document.getElementById('root')
function recover() {
  const retry=document.createElement('a')
  retry.href='./'
  retry.textContent='重新打开'
  root.style.cssText='padding:12vh 8vw;background:#faf5e9;color:#17253a;min-height:100vh'
  root.replaceChildren('未能打开相册，请检查游戏文件和本地连接。',retry)
}
window.addEventListener('error',recover,{once:true})
window.addEventListener('unhandledrejection',recover,{once:true})
let notice=''
const slots=titleSlots(message=>{ notice=message })
function title() {
  render(root,{screen:'title',scene:{},line:{},history:[],slots,notice,bg:'./sunset.webp',prepare},()=>{
    notice=''
    title()
  })
}
async function json(path) {
  const r = await fetch(path)
  if (!r.ok || !r.headers.get('content-type')?.includes('json')) throw Error(path)
  return r.json()
}

async function prepare(action,value) {
  if (root.inert) return
  root.inert=true
  root.setAttribute('aria-busy','true')
  try {
    // Only a confirmed new visit needs the opening frame. Start it beside
    // the game code and data, without taxing the title or a returning save.
    if (action==='start' && !slots[0] && root.dataset.prologue) {
      const preload=document.createElement('link')
      preload.rel='preload'
      preload.as='image'
      preload.href=root.dataset.prologue
      preload.fetchPriority='high'
      document.head.append(preload)
    }
    const [{boot},...data]=await Promise.all([
      import('./engine/app.js'),
      json('./contract.json'), json('./illustrations.json'),
      ...[1,2,3].map(y=>json('./story/y'+y+'/scenes.json'))
    ])
    boot(root,action,value,...data)
  } catch { recover() }
  finally {
    root.inert=false
    root.removeAttribute('aria-busy')
  }
}
title()