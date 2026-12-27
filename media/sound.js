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

export function play(id, volume) {
  const Audio = globalThis.AudioContext || globalThis.webkitAudioContext
  if (!Audio || !Number.isFinite(volume) || volume <= 0 || !Object.hasOwn(lengths, id)) return silent
  let source
  function stop() {
    if (!source) return
    source.onended = null
    source.stop()
    source.disconnect()
    source = undefined
  }
  try {
    if (!context || context.state === 'closed') context = new Audio()
    const buffer = context.createBuffer(1, Math.ceil(rate * lengths[id]), rate)
    const data = buffer.getChannelData(0)
    synthesize(id, data)
    for (let i = 0; i < data.length; i++) data[i] *= Math.min(1, volume)
    source = context.createBufferSource()
    source.buffer = buffer
    source.connect(context.destination)
    source.onended = () => {
      source.disconnect()
      source = undefined
    }
    source.start()
    if (context.state === 'suspended') context.resume().catch(stop)
    return stop
  } catch {
    // Audio is optional on clients with Web Audio disabled.
    source?.disconnect()
    return silent
  }
}

