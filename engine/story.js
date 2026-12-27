export function ending(c) {
  if (c.D12 === 'space' && c.D13 === 'away' && c.D14 === 'group') return 'E6'
  if (c.D11 === 'dinner' && c.D12 === 'talk' && c.D14 === 'keep') return 'E2'
  if (c.D06 === 'you' || c.D12 === 'talk') return 'E4'
  if (c.D10 === 'stay') return 'E5'
  if (c.D14 === 'keep') return 'E3'
  return 'E1'
}

export function createStory(scenes, spec) {
  const byId = new Map(scenes.map(s => [s.id, s]))
  const chapters = scenes.filter(s => !s.id.startsWith('E')).map(s => s.id)
  const memory = Object.fromEntries(Object.entries(spec.choices).map(([k,v]) => [k,Object.keys(v)[0]]))
  const original = c => Object.keys(memory).every(k => c[k] === memory[k])
  const point = state => byId.get(state.scene).lines[state.line]
  function matches(line,c) {
    return Object.entries(line.when ?? {}).every(([k, accepted]) => {
      const v = k === 'route' ? (original(c) ? 'original' : 'rewrite') : c[k]
      return Array.isArray(accepted) ? accepted.includes(v) : accepted === v
    })
  }
  function position(state, scene, line) {
    const {choices} = state
    const lines = byId.get(scene).lines
    while (line < lines.length && !matches(lines[line],choices)) line++
    if (line < lines.length) {
      state.scene = scene
      state.line = line
      return
    }
    if (scene.startsWith('E')) {
      state.screen = 'credits'
      return
    }
    position(state, chapters[chapters.indexOf(scene)+1] ?? ending(choices), 0)
  }
  function start(scene='P00',choices={}) {
    const state = {screen:'play',choices:{...choices},history:[]}
    position(state,scene,0)
    return state
  }
  function step(state, action, answer) {
    if (state.screen !== 'play') return false
    const line = point(state)
    if (action === 'exit' && line.seat) {
      Object.assign(state,start('E7'))
      return true
    }
    if (line.choice) {
      if (action !== 'choose' || !Object.hasOwn(spec.choices[line.choice],answer)) return false
      state.choices[line.choice] = answer
    } else if (line.seat ? action !== 'seat' : action !== 'next' && !(line.warning && action === 'skipWarning')) return false
    const {scene,line:index} = state
    state.history.push({scene,line:index,...(action === 'skipWarning' ? {skipped:true} : {})})
    let next = index+1
    if (action === 'skipWarning') {
      const lines = byId.get(scene).lines
      while (lines[next]?.warning === line.warning && !lines[next].choice) next++
    }
    position(state,scene,next)
    return true
  }
  function rewind(state,index) {
    const to = state.history[index]
    if (!to) return false
    for (const entry of state.history.splice(index)) {
      const {choice} = point(entry)
      if (choice) delete state.choices[choice]
    }
    Object.assign(state,{scene:to.scene,line:to.line,screen:'play'})
    return true
  }
  // Reconstruct the path rather than trusting indices or future choices in external saves.
  function restore(data) {
    const state = start(data.scene === 'E7' ? 'E7' : 'P00')
    if (!Array.isArray(data.history) || data.history.length > 10000) throw Error('history')
    for (const entry of data.history) {
      if (entry.scene !== state.scene || entry.line !== state.line) throw Error('position')
      const l = point(state)
      const action = l.seat ? 'seat' : l.choice ? 'choose' : entry.skipped ? 'skipWarning' : 'next'
      if (!step(state,action,data.choices[l.choice])) throw Error('action')
    }
    if (state.scene !== data.scene || state.line !== data.line || state.screen !== data.screen ||
        Object.keys(data.choices).length !== Object.keys(state.choices).length) throw Error('save')
    return state
  }
  function background(state) {
    const {lines} = byId.get(state.scene)
    for (let i=state.line;i>=0;i--) {
      if (!lines[i].bg || !matches(lines[i],state.choices)) continue
      const name = lines[i].bg
      const hash = name === 'street' && state.scene === 'C11' ? '#later'
        : name === 'photo' && state.choices.D14 === 'pair' ? '#pair' : ''
      return './media/'+name+'.svg'+hash
    }
    return './media/desks.svg'
  }
  const albumId = c => ending(c) === 'E1' && !original(c) ? 'E1-alt' : ending(c)
  return {byId, options:spec.choices, albumId, memory, original, point, start, step, rewind, restore, background, matches}
}