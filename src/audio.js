let engine,
  timer,
  tick = 0
let music = false,
  sound = true
export function unlock() {
  try {
    engine ??= new AudioContext()
    if (engine.state === 'suspended') engine.resume().catch(() => {})
  } catch {
    /* Audio remains optional. */
  }
}

function tone(n, delay, gain, duration) {
  if (!engine || engine.state !== 'running') return
  const t = engine.currentTime + delay
  const osc = engine.createOscillator(),
    amp = engine.createGain()
  osc.type = 'sine'
  osc.frequency.value = 440 * 2 ** ((n - 69) / 12)
  amp.gain.setValueAtTime(0.0001, t)
  amp.gain.exponentialRampToValueAtTime(gain, t + 0.012)
  amp.gain.exponentialRampToValueAtTime(0.0001, t + duration)
  osc.connect(amp).connect(engine.destination)
  osc.start(t)
  osc.stop(t + duration + 0.01)
}
export function play(type = 'tap') {
  if (!sound) return
  const notes = {
    tap: [74],
    match: [76, 79, 84],
    win: [72, 76, 79, 84, 88, 91],
    full: [67, 64, 60],
    undo: [72, 67],
    magic: [76, 81, 84, 88],
    shuffle: [69, 72, 76],
  }
  notes[type].forEach((n, i) => tone(n, i * 0.078, 0.095, 0.34))
}
export function audioState(settings, paused) {
  sound = settings.sound && !paused
  music = settings.music && settings.sound && !paused
  if (paused || !settings.sound) engine?.suspend().catch(() => {})
  else if (engine?.state === 'suspended') unlock()
  if (!music) {
    clearInterval(timer)
    timer = null
  }
  if (music && !timer)
    timer = setInterval(() => {
      const notes = [
        72, 76, 79, 83, 81, 79, 76, 0, 69, 72, 76, 79, 77, 76, 72, 0, 65, 69, 72, 76, 74, 72, 69, 0, 67, 71,
        74, 79, 76, 74, 72, 0,
      ]
      const n = notes[tick++ % notes.length]
      if (n) tone(n - 12, 0, 0.043, 1.15)
      if (tick % 8 === 1) tone(n - 24, 0, 0.038, 2.4)
    }, 355)
}
