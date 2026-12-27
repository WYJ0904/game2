// Only successful decodes can replace the fallback artwork. Keep a small warm set.
export function illustrations(shots,matches,load=decode) {
  const cache=new Map(),failed=new Set()
  let generation=0
  function request(path) {
    if (!/^\.\/media\/(?:cel|gemini)\/[\w-]+\/[\w-]+\.png$/.test(path) || failed.has(path)) return
    if (!cache.has(path)) {
      const entry={}
      entry.job=load(path).then(img=>entry.img=img).catch(()=>{ failed.add(path); return null })
      cache.set(path,entry)
      if (cache.size>5) cache.delete(cache.keys().next().value)
    }
    return cache.get(path)
  }
  return function select(state,ready,stage) {
    const turn=++generation
    if (!state) return
    const candidates=shots.filter(s=>s.scene===state.scene && s.to>=state.line && matches(s,state.choices))
    const shot=candidates.find(s=>s.from<=state.line)
    if (shot && stage) stage(shot)
    const current=shot && request(shot.path)
    if (current && !current.img) current.job.then(img=>{
      if (turn===generation) ready(img ? shot.path : './sunset.png')
    })
    const upcoming=new Set(candidates.map(s=>s.path))
    upcoming.delete(shot?.path)
    for (const future of [...upcoming].slice(0,2)) request(future)
    if (shot && failed.has(shot.path)) return './sunset.png'
    return current?.img ? shot.path : undefined
  }
}
async function decode(path) {
  const image=new Image()
  image.src=path
  await image.decode()
  return image
}