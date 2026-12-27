// Only successful decodes can replace the fallback artwork. Keep a small warm set.
export function illustrations(shots,matches,load=decode) {
  const cache=new Map(),failed=new Set()
  let generation=0
  function request(path) {
    if (!/^\.\/media\/gemini\/[\w-]+\/[\w-]+\.png$/.test(path) || failed.has(path)) return
    if (!cache.has(path)) {
      const entry={}
      entry.job=load(path).then(img=>entry.img=img).catch(()=>{ failed.add(path); return null })
      cache.set(path,entry)
      if (cache.size>5) cache.delete(cache.keys().next().value)
    }
    return cache.get(path)
  }
  return function select(state,ready) {
    const turn=++generation
    if (!state) return
    const candidates=shots.filter(s=>s.scene===state.scene && s.to>=state.line && matches(s,state.choices))
    const shot=candidates.find(s=>s.from<=state.line)
    const current=shot && request(shot.path)
    if (current && !current.img) current.job.then(img=>{
      if (img && turn===generation) ready(shot.path)
    })
    for (const future of candidates.filter(s=>s.from>state.line).slice(0,2)) request(future.path)
    return current?.img ? shot.path : undefined
  }
}
async function decode(path) {
  const image=new Image()
  image.src=path
  await image.decode()
  return image
}