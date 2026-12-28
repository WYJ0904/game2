const validPath=/^\.\/media\/cel\/[\w-]+\/[\w-]+\.[a-f0-9]{16}\.webp$/

// Warm only the current stage and the next two distinct assets. URLs are
// immutable; leave revisits beyond the small decoded set to the HTTP cache.
export function illustrations(shots,matches,load=decode) {
  const scenes=new Map(),cache=new Map(),failed=new Set()
  for(const s of shots) {
    if(!validPath.test(s.path) || (s.shot?.introPath&&!validPath.test(s.shot.introPath)) || (s.actors||[]).some(a=>!validPath.test(a.src))) throw Error('图片路径不合法')
    if(!scenes.has(s.scene)) scenes.set(s.scene,[])
    scenes.get(s.scene).push(s)
  }
  const order=[...scenes.keys()]
  let generation=0
  function request(path,priority) {
    if (failed.has(path)) return
    const hit=cache.get(path)
    if(hit) {
      cache.delete(path)
      cache.set(path,hit)
      if(priority==='high' && hit.img instanceof Object) hit.img.fetchPriority='high'
      return hit
    }
    const entry={}
    entry.job=load(path,priority).then(img=>entry.img=img).catch(()=>{failed.add(path);return null})
    cache.set(path,entry)
    if(cache.size>10) cache.delete(cache.keys().next().value)
    return entry
  }
  return function select(state,ready,stage) {
    const turn=++generation
    if (!state) return
    const list=scenes.get(state.scene) || []
    const shot=list.find(s=>s.from<=state.line && s.to>=state.line && matches(s,state.choices))
    if(shot?.shot?.introPath)request(shot.shot.introPath,'high')
    const current=shot && request(shot.path,'high')
    const present=new Set((shot?.actors||[]).map(a=>a.src))
    for(const src of present)request(src,'high')
    if(shot) stage?.(shot)
    if(current && !current.img) current.job.then(img=>{
      if (turn===generation) ready(img ? shot.path : './sunset.webp')
    })
    const next=new Set()
    function queue(s){
      if (!matches(s,state.choices)) return
      for(const path of [s.shot?.introPath,s.path,...(s.actors||[]).map(a=>a.src)]) {
        if(path && path!==shot?.path && !present.has(path) && next.size<2) next.add(path)
      }
    }
    for(const s of list) {
      if(s.from>state.line) queue(s)
      if(next.size===2)break
    }
    const following=order[order.indexOf(state.scene)+1]
    if(!next.size && following?.startsWith('C')) queue(scenes.get(following)[0])
    for(const path of next)request(path,'low')
    if(shot && failed.has(shot.path))return './sunset.webp'
    return current?.img ? shot.path : undefined
  }
}
async function decode(path,priority) {
  const img=new Image()
  img.decoding='async'
  img.fetchPriority=priority
  img.src=path
  await img.decode()
  return img
}