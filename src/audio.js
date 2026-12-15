import { composeGardenScore, composeRecord } from './score.js'

// Ритм и ноты написаны для сада: мягкие удары дерева, тёплые колокольчики,
// короткие переливы. Формат ноты: задержка, MIDI, длительность, громкость, тембр.
const cues = {
  ui: [[[0, 69, 0.095, 0.09, 'sine']]],
  tile: [
    [
      [0, 74, 0.1, 0.16, 'triangle'],
      [0.003, 86, 0.045, 0.025, 'sine'],
    ],
    [
      [0, 77, 0.08, 0.14, 'triangle'],
      [0.004, 89, 0.04, 0.022, 'sine'],
    ],
    [
      [0, 71, 0.11, 0.15, 'triangle'],
      [0.004, 83, 0.05, 0.024, 'sine'],
    ],
  ],
  match: [
    [
      [0, 74, 0.23, 0.18, 'triangle'],
      [0.065, 78, 0.24, 0.13, 'sine'],
      [0.13, 81, 0.33, 0.11, 'sine'],
    ],
    [
      [0, 76, 0.21, 0.17, 'triangle'],
      [0.07, 81, 0.26, 0.13, 'sine'],
      [0.15, 86, 0.31, 0.09, 'sine'],
    ],
  ],
  order: [
    [
      [0, 67, 0.34, 0.15, 'sine'],
      [0.085, 71, 0.36, 0.13, 'sine'],
      [0.17, 74, 0.46, 0.12, 'triangle'],
      [0.23, 83, 0.47, 0.08, 'sine'],
    ],
  ],
  flower: [
    [
      [0, 81, 0.24, 0.12, 'sine'],
      [0.09, 86, 0.32, 0.09, 'sine'],
      [0.17, 90, 0.42, 0.065, 'sine'],
    ],
  ],
  key: [
    [
      [0, 79, 0.13, 0.13, 'triangle'],
      [0.06, 86, 0.23, 0.095, 'sine'],
    ],
  ],
  win: [
    [
      [0, 62, 0.75, 0.16, 'triangle'],
      [0.02, 74, 0.31, 0.14, 'sine'],
      [0.14, 78, 0.36, 0.13, 'sine'],
      [0.26, 81, 0.43, 0.12, 'triangle'],
      [0.42, 86, 0.68, 0.13, 'sine'],
    ],
  ],
  full: [
    [
      [0, 57, 0.25, 0.14, 'triangle'],
      [0.15, 52, 0.32, 0.1, 'sine'],
    ],
  ],
  undo: [
    [
      [0, 77, 0.14, 0.12, 'sine'],
      [0.075, 69, 0.22, 0.12, 'triangle'],
    ],
  ],
  shuffle: [
    [
      [0, 67, 0.09, 0.1, 'triangle'],
      [0.058, 72, 0.1, 0.12, 'triangle'],
      [0.12, 69, 0.18, 0.09, 'triangle'],
    ],
  ],
  magic: [
    [
      [0, 76, 0.27, 0.12, 'sine'],
      [0.065, 83, 0.3, 0.1, 'sine'],
      [0.13, 88, 0.38, 0.08, 'sine'],
    ],
  ],
}

export const MAX_VOICES = 16
export const MUSIC_GAIN = 0.34
export const MASTER_GAIN = 0.78
const quiet = 0.0001

// Тот же синтез для живой игры и локального рендера фрагментов.
export function startGardenVoice(engine, destination, event, music, ended, offset = 0) {
  const [delay, midi, duration, volume, type] = event
  const at = offset + delay
  const osc = engine.createOscillator()
  const amp = engine.createGain()
  const v = { osc, amp, at, end: at + duration + 0.015 }
  osc.type = type
  osc.frequency.value = 440 * 2 ** ((midi - 69) / 12)
  amp.gain.value = quiet
  amp.gain.setValueAtTime(quiet, at)
  const attack = music ? 0.023 : 0.009
  amp.gain.exponentialRampToValueAtTime(volume, at + attack)
  if (music) {
    amp.gain.exponentialRampToValueAtTime(volume * 0.52, at + duration * 0.55)
  }
  amp.gain.exponentialRampToValueAtTime(quiet, at + duration)
  osc.connect(amp).connect(destination)
  osc.onended = () => {
    ended?.(v)
    osc.disconnect()
    amp.disconnect()
  }
  osc.start(at)
  osc.stop(v.end)
  return v
}

export function createAudio(
  makeContext = () => new (globalThis.AudioContext || globalThis.webkitAudioContext)(),
  every = setInterval,
  stop = clearInterval,
  compose = composeGardenScore
) {
  let engine, buses, master, timer, score, preview
  let cursor = 0
  let barOnHold = 0
  let epoch = 0
  let cycle = 0
  let launchAt = 0
  let newDeal = false
  const prefs = { sound: false, effects: true, music: false, paused: true, onBoard: false, level: 1 }
  const voices = new Set()
  const forget = (v) => voices.delete(v)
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

  function voice(bus, offset, event) {
    if (voices.size >= MAX_VOICES) return
    const v = startGardenVoice(engine, buses[bus], event, bus === 'music', forget, offset)
    v.bus = bus
    voices.add(v)
  }

  function release(bus) {
    if (!engine || engine.state === 'closed') return
    const now = engine.currentTime
    for (const v of voices) {
      if (v.bus !== bus || v.end <= now) continue
      if (v.at > now) {
        // Отменённый до запуска голос не звучит. Не ждём асинхронного
        // onended, иначе при быстрой смене все слоты ещё заняты старой темой.
        v.end = now
        forget(v)
      } else {
        fade(v.amp.gain, quiet, now)
        v.end = Math.min(v.end, now + 0.05)
      }
      v.osc.stop(v.end)
    }
  }

  function schedule() {
    if (!gains.music || engine.state !== 'running') return
    const now = engine.currentTime
    // Один планировщик: в альбоме нет фоновой петли и второй партии уровня.
    if (preview) {
      const { events, duration } = preview.sheet
      if (now >= epoch + duration) return stopRecord()
      while (cursor < events.length && epoch + events[cursor][0] < now + 0.19) {
        if (epoch + events[cursor][0] >= now) voice('music', epoch, events[cursor])
        cursor++
      }
      return
    }
    const elapsedCycles = Math.floor((now - epoch) / score.duration)
    // Пропущенные ноты не догоняем. Пропущенные целиком циклы не перебираем.
    if (elapsedCycles > cycle) {
      cycle = elapsedCycles
      cursor = 0
    }
    let base = epoch + cycle * score.duration
    let at = base + score.events[cursor][0]
    // Первая отрисовка нового сезона с раздачей может задержать таймер.
    // Только на переходе заранее ставим начало темы на часы Web Audio;
    // далее снова короткая очередь. Пауза снимает и будущие ноты.
    const until = newDeal ? launchAt + 1.15 : now + 0.19
    newDeal = false
    while (at < until) {
      if (at >= now) voice('music', base, score.events[cursor])
      cursor++
      if (cursor === score.events.length) {
        cursor = 0
        base = epoch + ++cycle * score.duration
      }
      at = base + score.events[cursor][0]
    }
  }

  function haltMusic(reset = false) {
    if (timer !== undefined) {
      stop(timer)
      timer = undefined
      const now = engine.currentTime
      if (!reset && !preview && now >= launchAt) {
        const elapsed = (now - epoch) % score.duration
        barOnHold = Math.min(score.starts.length - 1, Math.floor(elapsed / score.bar))
      }
      release('music')
    }
    if (reset) {
      score = undefined
      barOnHold = 0
    }
  }

  function reconcile() {
    if (!engine || !buses || engine.state === 'closed') {
      haltMusic()
      return
    }
    const enabled = prefs.sound && !prefs.paused
    const masterLevel = enabled ? MASTER_GAIN : 0
    const effectsLevel = enabled && prefs.effects ? 0.42 : 0
    const musicLevel = enabled && (preview || (prefs.music && prefs.onBoard)) ? MUSIC_GAIN : 0
    if (masterLevel !== gains.master) {
      gains.master = masterLevel
      fade(master.gain, masterLevel, engine.currentTime)
    }
    if (effectsLevel !== gains.effects) {
      gains.effects = effectsLevel
      fade(buses.effects.gain, effectsLevel, engine.currentTime)
      if (!effectsLevel) release('effects')
    }
    if (musicLevel !== gains.music) {
      gains.music = musicLevel
      fade(buses.music.gain, musicLevel, engine.currentTime)
    }
    if (!musicLevel || engine.state !== 'running') {
      haltMusic()
      return
    }
    if (timer === undefined) {
      // Держим только текущую пьесу. Ходы, настройки и пауза её не пересобирают.
      if (!preview) score ??= compose(prefs.level)
      // Старые голоса живут не дольше 50 мс. Новый такт начинается после них.
      launchAt = engine.currentTime + 0.07
      epoch = preview ? launchAt : launchAt - barOnHold * score.bar
      cursor = preview ? 0 : score.starts[barOnHold]
      cycle = 0
      schedule()
      timer = every(schedule, 85)
    }
  }

  function state(settings, paused, onBoard, level = 1) {
    if (preview && (paused || onBoard || settings.sound !== true || level !== prefs.level)) stopRecord()
    if (level !== prefs.level) {
      haltMusic(true)
      // При холодной загрузке контекст ещё закрыт, раздача уже началась.
      newDeal = engine?.state === 'running'
    }
    prefs.sound = settings.sound === true
    prefs.effects = settings.effects !== false
    prefs.music = settings.music === true
    prefs.paused = paused
    prefs.onBoard = onBoard
    prefs.level = level
    reconcile()
  }

  // Создаём/пробуждаем контекст только из доверенного действия интерфейса.
  function unlock() {
    if (!prefs.sound || prefs.paused || (!prefs.effects && !prefs.music && !preview)) return
    const request = preview
    const failed = () => {
      if (request && request === preview) stopRecord(true)
    }
    try {
      if (!engine || engine.state === 'closed') {
        haltMusic()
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
        const current = engine
        current.addEventListener?.('statechange', () => {
          if (current !== engine) return
          if (current.state === 'closed' && preview) stopRecord(true)
          else reconcile()
        })
      }
      if (engine.state !== 'running') Promise.resolve(engine.resume()).then(reconcile, failed)
      reconcile()
    } catch {
      failed()
    }
  }

  function stopRecord(failed = false) {
    if (!preview) return
    haltMusic()
    const { done } = preview
    preview = undefined
    reconcile()
    done(failed)
  }

  function playRecord(page, duet, done) {
    if (!prefs.sound || prefs.onBoard || prefs.paused) return
    stopRecord()
    preview = { sheet: composeRecord(page, duet), done }
    unlock()
  }

  function play(type = 'ui') {
    if (!gains.effects || engine?.state !== 'running' || prefs.paused) return
    const patterns = cues[type]
    if (!patterns) return
    const index = (counts[type] = ((counts[type] ?? -1) + 1) % patterns.length)
    const at = engine.currentTime + 0.006
    for (const note of patterns[index]) voice('effects', at, note)
  }
  return { state, play, unlock, playRecord, stopRecord }
}

export const { state: audioState, play, unlock, playRecord, stopRecord } = createAudio()
