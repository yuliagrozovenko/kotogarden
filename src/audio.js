// Ритм и ноты написаны для сада: мягкие удары дерева, тёплые колокольчики,
// короткие переливы. Формат ноты: MIDI, задержка, длительность, громкость, тембр.
const cues = {
  ui: [[[69, 0, 0.095, 0.09, 'sine']]],
  tile: [
    [
      [74, 0, 0.1, 0.16, 'triangle'],
      [86, 0.003, 0.045, 0.025, 'sine'],
    ],
    [
      [77, 0, 0.08, 0.14, 'triangle'],
      [89, 0.004, 0.04, 0.022, 'sine'],
    ],
    [
      [71, 0, 0.11, 0.15, 'triangle'],
      [83, 0.004, 0.05, 0.024, 'sine'],
    ],
  ],
  match: [
    [
      [74, 0, 0.23, 0.18, 'triangle'],
      [78, 0.065, 0.24, 0.13, 'sine'],
      [81, 0.13, 0.33, 0.11, 'sine'],
    ],
    [
      [76, 0, 0.21, 0.17, 'triangle'],
      [81, 0.07, 0.26, 0.13, 'sine'],
      [86, 0.15, 0.31, 0.09, 'sine'],
    ],
  ],
  order: [
    [
      [67, 0, 0.34, 0.15, 'sine'],
      [71, 0.085, 0.36, 0.13, 'sine'],
      [74, 0.17, 0.46, 0.12, 'triangle'],
      [83, 0.23, 0.47, 0.08, 'sine'],
    ],
  ],
  flower: [
    [
      [81, 0, 0.24, 0.12, 'sine'],
      [86, 0.09, 0.32, 0.09, 'sine'],
      [90, 0.17, 0.42, 0.065, 'sine'],
    ],
  ],
  key: [
    [
      [79, 0, 0.13, 0.13, 'triangle'],
      [86, 0.06, 0.23, 0.095, 'sine'],
    ],
  ],
  win: [
    [
      [62, 0, 0.75, 0.16, 'triangle'],
      [74, 0.02, 0.31, 0.14, 'sine'],
      [78, 0.14, 0.36, 0.13, 'sine'],
      [81, 0.26, 0.43, 0.12, 'triangle'],
      [86, 0.42, 0.68, 0.13, 'sine'],
    ],
  ],
  full: [
    [
      [57, 0, 0.25, 0.14, 'triangle'],
      [52, 0.15, 0.32, 0.1, 'sine'],
    ],
  ],
  undo: [
    [
      [77, 0, 0.14, 0.12, 'sine'],
      [69, 0.075, 0.22, 0.12, 'triangle'],
    ],
  ],
  shuffle: [
    [
      [67, 0, 0.09, 0.1, 'triangle'],
      [72, 0.058, 0.1, 0.12, 'triangle'],
      [69, 0.12, 0.18, 0.09, 'triangle'],
    ],
  ],
  magic: [
    [
      [76, 0, 0.27, 0.12, 'sine'],
      [83, 0.065, 0.3, 0.1, 'sine'],
      [88, 0.13, 0.38, 0.08, 'sine'],
    ],
  ],
}

const melody = [
  74, 0, 78, 81, 83, 81, 76, 0, 78, 0, 74, 71, 76, 78, 74, 0, 71, 74, 79, 81, 79, 74, 67, 0, 76, 0, 74, 71,
  69, 76, 74, 0,
]
const roots = [50, 47, 43, 45]
export const MAX_VOICES = 16
const stepTime = 0.465
const quiet = 0.0001

export function createAudio(
  makeContext = () => new (globalThis.AudioContext || globalThis.webkitAudioContext)(),
  every = setInterval,
  stop = clearInterval
) {
  let engine, buses, master, timer
  let step = 0
  let next = 0
  let prefs = { sound: false, effects: true, music: false, paused: true, onBoard: false }
  const voices = new Set()
  const counts = Object.create(null)
  const gains = { master: 0, effects: 0, music: 0 }

  function fade(param, amount, now) {
    if (typeof param.cancelAndHoldAtTime === 'function') param.cancelAndHoldAtTime(now)
    else {
      const current = param.value
      param.cancelScheduledValues(now)
      param.setValueAtTime(current, now)
    }
    param.setTargetAtTime(amount, now, 0.014)
  }

  function voice(bus, [midi, delay, duration, volume, type], start) {
    if (voices.size >= MAX_VOICES) return
    const at = start + delay
    const osc = engine.createOscillator()
    const amp = engine.createGain()
    const v = { bus, osc, amp, at, end: at + duration + 0.015 }
    voices.add(v)
    osc.type = type
    osc.frequency.value = 440 * 2 ** ((midi - 69) / 12)
    amp.gain.value = quiet
    amp.gain.setValueAtTime(quiet, at)
    amp.gain.exponentialRampToValueAtTime(volume, at + 0.009)
    amp.gain.exponentialRampToValueAtTime(quiet, at + duration)
    osc.connect(amp).connect(buses[bus])
    osc.onended = () => {
      voices.delete(v)
      osc.disconnect()
      amp.disconnect()
    }
    osc.start(at)
    osc.stop(v.end)
  }

  function release(bus) {
    const now = engine.currentTime
    for (const v of voices) {
      if (v.bus !== bus || v.end <= now) continue
      if (v.at > now) v.end = now
      else {
        fade(v.amp.gain, quiet, now)
        v.end = Math.min(v.end, now + 0.05)
      }
      v.osc.stop(v.end)
    }
  }

  function schedule() {
    if (!gains.music || engine.state !== 'running') return
    const now = engine.currentTime
    // После сна вкладки не проигрываем очередь пропущенных нот.
    if (next < now) next = now + 0.035
    while (next < now + 0.19) {
      const n = melody[step % melody.length]
      const root = roots[Math.floor((step % melody.length) / 8)]
      if (n) voice('music', [n, 0, 0.62, 0.11, 'sine'], next)
      if (step % 4 === 0) voice('music', [root + (step % 8 ? 7 : 0), 0.025, 1.65, 0.1, 'triangle'], next)
      if (step % 8 === 6) voice('music', [root + 19, 0.055, 0.95, 0.075, 'sine'], next)
      step = (step + 1) % melody.length
      next += stepTime
    }
  }

  function reconcile() {
    if (!engine || !buses || engine.state === 'closed') return
    const enabled = prefs.sound && !prefs.paused
    const levels = {
      master: enabled ? 0.78 : 0,
      effects: enabled && prefs.effects ? 0.42 : 0,
      music: enabled && prefs.music && prefs.onBoard ? 0.34 : 0,
    }
    for (const [channel, amount] of Object.entries(levels)) {
      if (amount === gains[channel]) continue
      gains[channel] = amount
      const param = (channel === 'master' ? master : buses[channel]).gain
      fade(param, amount, engine.currentTime)
      if (!amount && channel !== 'master') release(channel)
    }
    if (gains.music && engine.state === 'running') {
      if (timer === undefined) {
        next = engine.currentTime + 0.035
        schedule()
        timer = every(schedule, 85)
      }
    } else if (timer !== undefined) {
      stop(timer)
      timer = undefined
    }
  }

  function state(settings, paused, onBoard) {
    prefs = {
      sound: settings.sound === true,
      effects: settings.effects !== false,
      music: settings.music === true,
      paused,
      onBoard,
    }
    reconcile()
  }

  // Создаём/пробуждаем контекст только из доверенного действия интерфейса.
  function unlock() {
    if (!prefs.sound || prefs.paused || (!prefs.effects && !prefs.music)) return
    try {
      if (!engine || engine.state === 'closed') {
        engine = makeContext()
        master = engine.createGain()
        master.gain.value = 0
        master.connect(engine.destination)
        buses = {}
        for (const name of ['effects', 'music']) {
          const output = engine.createGain()
          output.gain.value = 0
          output.connect(master)
          buses[name] = output
          gains[name] = 0
        }
        gains.master = 0
        voices.clear()
        if (timer !== undefined) stop(timer)
        timer = undefined
        engine.addEventListener?.('statechange', reconcile)
      }
      if (engine.state !== 'running') Promise.resolve(engine.resume()).then(reconcile, () => {})
      reconcile()
    } catch {
      /* Игра продолжает работать, если звуковой контекст недоступен. */
    }
  }

  function play(type = 'ui') {
    if (!gains.effects || engine?.state !== 'running' || prefs.paused) return
    const patterns = cues[type]
    if (!patterns) return
    const index = (counts[type] = ((counts[type] ?? -1) + 1) % patterns.length)
    const at = engine.currentTime + 0.006
    for (const note of patterns[index]) voice('effects', note, at)
  }
  return { state, play, unlock }
}

export const { state: audioState, play, unlock } = createAudio()
