// After the Bell • one finite source per cue, generated only after user input.
let context
const silent = () => {}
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

// Session cache is bounded to two local tracks. Cues share one AudioContext.
const tracks = new Map()
const layers = new Set()
const effects = new Set()
let current

function unlock() {
  const Audio = globalThis.AudioContext || globalThis.webkitAudioContext
  if (!Audio) return false
  if (!context || context.state === 'closed') context = new Audio()
  if (context.state === 'suspended') context.resume().catch(mute)
  return true
}

function mute() {
  for (const stop of effects) stop()
  for (const layer of layers) layer.stop(true)
}

export function play(id, volume) {
  if (volume === 0) mute()
  if (!Number.isFinite(volume) || volume <= 0 || !Object.hasOwn(lengths, id)) return silent
  let source
  function release() {
    if (!source) return
    source.onended = null
    source.disconnect()
    source = null
    effects.delete(stop)
  }
  function stop() {
    if (source) source.stop()
    release()
  }
  try {
    if (!unlock()) return silent
    const buffer = context.createBuffer(1, Math.ceil(rate * lengths[id]), rate)
    const data = buffer.getChannelData(0)
    synthesize(id, data)
    // Keep the short mechanical sounds level with the bell.
    const gain = Math.min(1, volume) * ({shutter:.63, desk:.82, tap:.84, steps:.86}[id] ?? 1)
    for (let i = 0; i < data.length; i++) data[i] *= gain
    source = context.createBufferSource()
    source.buffer = buffer
    source.connect(context.destination)
    source.onended = release
    source.start()
    effects.add(stop)
    return stop
  } catch {
    release()
    return silent
  }
}

function loadTrack(file) {
  if (!tracks.has(file)) {
    // One request per file, even if the player changes scenes during decoding.
    const result = fetch(new URL(file, import.meta.url),{priority:'low'})
      .then(response => {
        if (!response.ok) throw Error('Audio unavailable')
        return response.arrayBuffer()
      })
      .then(data => context.decodeAudioData(data))
      .catch(() => null)
    tracks.set(file, result)
  }
  return tracks.get(file)
}

function layerFor(file, level, cutoff, offset) {
  const bus = context.createGain()
  const filter = context.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = cutoff
  filter.Q.value = -.5
  filter.connect(bus)
  bus.connect(context.destination)
  let source, retiring = false
  const layer = {stop}
  layers.add(layer)
  function release() {
    if (!layers.delete(layer)) return
    if (source) {
      source.onended = null
      source.disconnect()
      source = null
    }
    filter.disconnect()
    bus.disconnect()
  }
  function stop(immediate = false) {
    if (!layers.has(layer)) return
    if (immediate || !source || context.state !== 'running') {
      source?.stop()
      release()
    } else if (!retiring) {
      retiring = true
      const now = context.currentTime
      const volume = bus.gain.value
      bus.gain.cancelScheduledValues(now)
      bus.gain.setValueAtTime(volume, now)
      bus.gain.linearRampToValueAtTime(0, now + .36)
      source.stop(now + .38)
    }
  }
  loadTrack(file).then(buffer => {
    if (!buffer || !layers.has(layer)) return release()
    source = context.createBufferSource()
    source.buffer = buffer
    source.loop = true
    source.connect(filter)
    source.onended = release
    const now = context.currentTime
    bus.gain.setValueAtTime(0, now)
    bus.gain.linearRampToValueAtTime(level, now + .55)
    source.start(now, offset % buffer.duration)
  }).catch(release)
  return layer
}

export function ambience(scene, bg, volume) {
  current?.()
  if (!Number.isFinite(volume) || volume <= 0) {
    mute()
    return silent
  }
  // Rapid reading retains at most one fading layer and one incoming layer.
  while (layers.size > 1) layers.values().next().value.stop(true)
  const music = scene === 'P00' || ['E2','E3','E5'].includes(scene) && bg !== 'reality'
  const outdoor = ['street','yard','window','corridor'].includes(bg)
  const hushed = ['messages','reality','empty','dorm','hospital'].includes(bg)
  // Leave the final memory answer and the exit dialogue completely dry.
  if ((scene === 'E1' && ['desks','reality'].includes(bg)) || scene === 'E7') {
    mute()
    return silent
  }
  try {
    if (!unlock()) return silent
    const level = Math.min(volume, 1) * (music ? .54 : outdoor ? .49 : hushed ? .17 : .31)
    const layer = music
      ? layerFor('after-the-bell.mp3', level, 14500, 0)
      : layerFor('open-window.mp3', level, outdoor ? 14500 : hushed ? 630 : 3050, context.currentTime)
    function stop(immediate = false) {
      if (current === stop) {
        current = null
        if (immediate) return mute()
      }
      layer.stop(immediate)
    }
    current = stop
    return stop
  } catch {
    mute()
    return silent
  }
}
