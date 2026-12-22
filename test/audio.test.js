import test from 'node:test'
import assert from 'node:assert/strict'
import { createAudio, MAX_VOICES, fruitCue } from '../src/audio.js'
import { deal, fruitNames, layout, pick, start, LEVELS } from '../src/game.js'
import { composeGardenScore } from '../src/score.js'

class Param {
  value = 0
  levels = []
  canceled = []
  setValueAtTime(value) {
    this.value = value
  }
  exponentialRampToValueAtTime() {}
  linearRampToValueAtTime(value, at) {
    this.ramp = { value, at }
  }
  cancelAndHoldAtTime(time) {
    this.canceled.push(time)
  }
  cancelScheduledValues(time) {
    this.canceled.push(time)
  }
  setTargetAtTime(value, at, fade) {
    this.levels.push({ value, at, fade })
  }
}
class AudioMock {
  state = 'running'
  destination = {}
  currentTime = 0
  oscillators = []
  createPeriodicWave(real, imag) {
    return { real, imag }
  }
  channels = []
  createGain() {
    const node = {
      gain: new Param(),
      connect(to) {
        this.output = to
        return to
      },
      disconnect() {},
    }
    this.channels.push(node)
    return node
  }
  createOscillator() {
    const osc = {
      frequency: { value: 0 },
      detune: new Param(),
      setPeriodicWave(wave) {
        this.type = 'custom'
        this.wave = wave
      },
      connect(to) {
        this.output = to
        return to
      },
      start(at) {
        this.starts = at
      },
      stop(at) {
        this.ends = at
      },
      disconnect() {},
    }
    this.oscillators.push(osc)
    return osc
  }
  advance(to) {
    this.currentTime = to
    for (const osc of this.oscillators) {
      if (!osc.done && osc.ends <= to) {
        osc.done = true
        osc.onended()
      }
    }
  }
}

function setup(compose) {
  let opened = 0
  const context = new AudioMock()
  const timers = new Map()
  const api = createAudio(
    () => {
      opened++
      return context
    },
    (fn) => {
      const id = Symbol('timer')
      timers.set(id, fn)
      return id
    },
    (id) => timers.delete(id),
    compose
  )
  function tick(time) {
    context.advance(time)
    for (const schedule of timers.values()) schedule()
  }
  return { context, timers, tick, opened: () => opened, ...api }
}

test('контекст и музыка не запускаются до жеста, эффекты и музыка переключаются независимо', () => {
  const x = setup()
  const prefs = { sound: true, music: true, effects: false }
  x.state(prefs, false, true)
  x.play('tile')
  assert.equal(x.opened(), 0)
  assert.equal(x.timers.size, 0)
  x.unlock()
  assert.equal(x.opened(), 1)
  assert.equal(x.timers.size, 1)
  const score = x.context.oscillators.length
  assert.ok(score > 0)
  x.play('tile')
  assert.equal(x.context.oscillators.length, score)
  x.state({ ...prefs, music: false, effects: true }, false, true)
  assert.equal(x.timers.size, 0)
  const tileSignature = () => {
    const from = x.context.oscillators.length
    x.play('tile')
    return x.context.oscillators.slice(from).map((osc) => osc.frequency.value)
  }
  assert.notDeepEqual(tileSignature(), tileSignature())
  x.state({ ...prefs, music: false, effects: true, sound: false }, false, true)
  assert.deepEqual(tileSignature(), [])
  const last = x.context.channels[0].gain.levels.at(-1)
  assert.equal(last.value, 0)
  assert.ok(last.fade > 0)
})

test('затухание выключает оба канала на паузе, меню останавливает только музыку', () => {
  const x = setup()
  const prefs = { sound: true, music: true }
  x.state(prefs, false, true)
  x.unlock()
  x.context.advance(0.1)
  x.play('match')
  const sustain = composeGardenScore(1).events[0][2]
  assert.ok(sustain > 0.5 && x.context.oscillators[0].ends >= sustain + 0.07)
  const original = x.context.oscillators.length
  x.state(prefs, true, true)
  assert.equal(x.timers.size, 0)
  assert.ok(x.context.oscillators.every((osc) => osc.ends <= 0.151))
  assert.equal(x.context.channels[0].gain.levels.at(-1).value, 0)
  x.play('win')
  assert.equal(x.context.oscillators.length, original)
  x.context.advance(1)
  x.state(prefs, false, false)
  assert.equal(x.timers.size, 0)
  x.play()
  assert.ok(x.context.oscillators.length > original)
  x.state(prefs, false, true)
  assert.equal(x.timers.size, 1)
})

test('ограничитель сохраняет потолок голосов при быстрых ходах и возвращает голоса после затухания', () => {
  const x = setup()
  x.state({ sound: true, music: true }, false, true)
  x.unlock()
  for (let i = 0; i < 80; i++) x.play(i % 2 ? 'match' : 'order')
  assert.equal(x.context.oscillators.length, MAX_VOICES)
  x.context.advance(3)
  x.play('win')
  assert.ok(x.context.oscillators.length > MAX_VOICES)
  assert.ok(x.context.oscillators.filter((osc) => !osc.done).length <= MAX_VOICES)
})

test('частые события имеют варианты, награды и помощники звучат по-разному', () => {
  const x = setup()
  x.state({ sound: true }, false, true)
  x.unlock()
  const signature = (key) => {
    const before = x.context.oscillators.length
    x.play(key)
    const result = x.context.oscillators
      .slice(before)
      .map((osc) => [osc.type, Math.round(osc.frequency.value)])
    x.context.advance(x.context.currentTime + 2)
    assert.ok(result.length)
    return result
  }
  assert.notDeepEqual(signature('match'), signature('match'))
  const names = ['tile', 'match', 'order', 'flower', 'key', 'win', 'full', 'undo', 'shuffle', 'magic']
  assert.equal(new Set(names.map((name) => JSON.stringify(signature(name)))).size, names.length)
})

test('поздний resume не запускает ничего, если в ожидании вкладка ушла на паузу', async () => {
  const x = setup()
  const prefs = { sound: true, music: true }
  x.context.state = 'suspended'
  let resume
  x.context.resume = () =>
    new Promise((resolve) => {
      resume = resolve
    })
  x.state(prefs, false, true)
  x.unlock()
  assert.equal(x.opened(), 1)
  assert.equal(x.context.oscillators.length, 0)
  x.state(prefs, true, true)
  x.context.state = 'running'
  resume()
  await Promise.resolve()
  x.play('tile')
  assert.equal(x.timers.size, 0)
  assert.equal(x.context.oscillators.length, 0)
  x.state(prefs, false, true)
  assert.equal(x.timers.size, 1)
  assert.ok(x.context.oscillators.length > 0)
})

test('все 12 плодов звучат по-разному, вторая плитка и тройка развивают мотив', () => {
  const signatures = new Set()
  for (const [fruit, name] of fruitNames.entries()) {
    const x = setup()
    x.state({ sound: true, effects: true, music: false }, false, true, 1)
    x.unlock()
    for (const stage of [1, 2, 3]) {
      const first = x.context.oscillators.length
      x.play(stage === 3 ? 'match' : 'tile', fruit, stage)
      const notes = x.context.oscillators.slice(first)
      assert.equal(notes.length, fruitCue(fruit, stage).length)
      assert.ok(notes.length >= (stage === 3 ? 4 : 2), name)
      signatures.add(
        JSON.stringify(notes.map((v) => [v.frequency.value, v.type, v.starts, v.detune.ramp?.value]))
      )
    }
    const before = x.context.oscillators.length
    x.state({ sound: true, effects: false, music: true }, false, true, 1)
    const music = x.context.oscillators.length
    assert.ok(music > before)
    x.play('tile', fruit)
    assert.equal(x.context.oscillators.length, music)
  }
  assert.equal(signatures.size, fruitNames.length * 3)
})
const atStart = (score, bar = 0, window = 0.12) => {
  const first = score.starts[bar]
  return score.events
    .slice(first)
    .filter(([at]) => at - score.events[first][0] < window)
    .map((event) => Math.round(440 * 2 ** ((event[1] - 69) / 12)))
}
const notesOf = (oscillators) => oscillators.map((osc) => Math.round(osc.frequency.value))

test('партитура компилируется один раз на карту, пауза возвращает такт, смена начинает новую', () => {
  const calls = []
  const x = setup((level) => {
    calls.push(level)
    return composeGardenScore(level)
  })
  const prefs = { sound: true, music: true, effects: false }
  x.state(prefs, false, true, 1)
  assert.deepEqual(calls, [])
  x.unlock()
  assert.deepEqual(calls, [1])
  const first = composeGardenScore(1)
  assert.deepEqual(notesOf(x.context.oscillators), atStart(first))

  // 20 ходов, обновления UI и настройки на той же карте.
  for (let i = 1; i <= 20; i++) {
    x.tick(i * 0.19)
    x.state(prefs, false, true, 1)
  }
  const boundary = x.context.oscillators.length
  x.state(prefs, true, true, 1)
  x.state(prefs, true, false, 1)
  assert.equal(x.timers.size, 0)
  x.state(prefs, false, false, 1)
  assert.equal(x.context.oscillators.length, boundary)
  const now = x.context.currentTime
  x.state(prefs, false, true, 1)
  assert.deepEqual(calls, [1])
  assert.deepEqual(notesOf(x.context.oscillators.slice(boundary)), atStart(first, 1))
  assert.ok(x.context.oscillators.slice(boundary).every((note) => note.starts >= now + 0.069))
  assert.ok(x.context.oscillators.slice(0, boundary).every((note) => note.ends <= now + 0.051))

  const swap = x.context.oscillators.length
  x.state(prefs, false, true, 500)
  assert.deepEqual(calls, [1, 500])
  assert.equal(x.timers.size, 1)
  assert.deepEqual(notesOf(x.context.oscillators.slice(swap)), atStart(composeGardenScore(500), 0, 1.15))
  assert.ok(x.context.oscillators.slice(0, swap).every((note) => note.ends <= now + 0.051))
  x.state({ ...prefs, music: false }, false, true, 241)
  assert.deepEqual(calls, [1, 500])
  x.tick(now + 2)
  x.state(prefs, false, true, 241)
  x.state(prefs, false, true, 1)
  assert.deepEqual(calls, [1, 500, 241, 1], 'хранится только текущая карта')
})

test('петля повторяет и высоты, и интервалы, после долгой задержки очередь не догоняет пропуски', () => {
  const level = 241
  const score = composeGardenScore(level)
  const x = setup()
  x.state({ sound: true, music: true }, false, true, level)
  x.unlock()
  const base = x.context.oscillators[0].starts
  const first = x.context.oscillators.length
  for (let t = 0.085; t < score.duration + base; t += 0.085) x.tick(t)
  const notes = x.context.oscillators
  assert.equal(notes.filter((n) => n.starts < base + score.duration).length, score.events.length)
  const next = notes.filter((n) => n.starts >= base + score.duration)
  assert.equal(next.length, first)
  assert.deepEqual(notesOf(next), notesOf(notes.slice(0, first)))
  assert.ok(next.every((n, idx) => Math.abs(n.starts - notes[idx].starts - score.duration) < 1e-9))

  const length = notes.length
  const after = base + score.duration * 5000 - 0.055
  x.tick(after)
  assert.ok(notes.slice(length).length > 0 && notes.slice(length).length <= 4)
  assert.ok(notes.slice(length).every((n) => n.starts >= after && n.starts < after + 0.19))
})

test('отложенный resume не воспроизводит старую карту после переключений и вложенной паузы', async () => {
  const called = []
  const x = setup((level) => {
    called.push(level)
    return composeGardenScore(level)
  })
  const prefs = { sound: true, music: true }
  x.context.state = 'suspended'
  let resume
  x.context.resume = () => new Promise((resolved) => (resume = resolved))
  x.state(prefs, false, true, 1)
  x.unlock()
  x.state(prefs, true, true, 241)
  x.state(prefs, true, false, 500)
  x.context.state = 'running'
  resume()
  await Promise.resolve()
  assert.deepEqual(called, [])
  assert.equal(x.context.oscillators.length, 0)
  x.state(prefs, false, true, 500)
  assert.deepEqual(called, [500])
  assert.deepEqual(notesOf(x.context.oscillators), atStart(composeGardenScore(500)))
})

test('пластинка не зацикливается и не вытесняет партию уровня, пауза и выключение гасят ноты', () => {
  let scores = 0
  const x = setup((level) => {
    scores++
    return composeGardenScore(level)
  })
  const prefs = { sound: true, music: true, effects: false }
  const ended = []
  const listen = () => x.playRecord(0, true, (error) => ended.push(error))
  x.state(prefs, false, true)
  listen()
  assert.equal(x.opened(), 0)
  x.unlock()
  x.tick(3)
  x.state(prefs, false, false)
  listen()
  assert.equal(x.timers.size, 1)
  for (let t = 3.02; t <= 16; t += 0.05) x.tick(t)
  assert.equal(x.timers.size, 0)
  assert.deepEqual(ended, [false])
  assert.equal(
    x.context.oscillators.every((o) => o.done),
    true
  )
  x.state(prefs, false, true)
  assert.equal(scores, 1)
  x.state({ ...prefs, music: false }, false, false)
  listen()
  assert.equal(x.timers.size, 1)
  x.state(prefs, true, false)
  x.state(prefs, false, false)
  assert.equal(x.timers.size, 0)
  listen()
  x.state({ ...prefs, sound: false }, false, false)
  listen()
  assert.deepEqual(ended, [false, false, false])
  assert.equal(x.timers.size, 0)
  assert.equal(x.opened(), 1)
})

test('при недоступном Web Audio запись завершается со статусом ошибки', () => {
  const a = createAudio(() => {
    throw Error('No audio')
  })
  a.state({ sound: true }, false, false)
  const ended = []
  a.playRecord(3, false, (failed) => ended.push(failed))
  assert.deepEqual(ended, [true])
})

test('первая раздача после смены поля: задержка главного потока 620 мс не вырезает затакт', () => {
  const x = setup()
  const prefs = { sound: true, music: true, effects: false }
  x.state(prefs, false, false, 2)
  x.unlock()
  const daily = 20261215
  const piece = composeGardenScore(daily)
  x.state(prefs, false, false, daily)
  x.state(prefs, false, true, daily)
  // Смена сезона и раздача могут задержать первые вызовы setInterval.
  const queued = x.context.oscillators.slice()
  const beginning = queued[0].starts
  const expected = piece.events.filter(([at]) => beginning + at < 0.62)
  assert.ok(expected.length >= 3)
  assert.deepEqual(
    notesOf(queued.filter((osc) => osc.starts < 0.62)),
    expected.map(([, midi]) => Math.round(440 * 2 ** ((midi - 69) / 12)))
  )
  for (const [index, [at]] of expected.entries())
    assert.ok(Math.abs(queued[index].starts - beginning - at) < 1e-7)
  x.tick(0.62)
  assert.equal(x.context.oscillators.filter((o) => o.starts < 0.62).length, expected.length)
  assert.ok(queued.some((o) => o.starts > 0.62))
  x.state(prefs, true, false, daily)
  assert.ok(queued.every((o) => o.ends <= 0.671))
  assert.equal(x.timers.size, 0)
})

test('быстрый сбор на всех картах сохраняет первую ноту и сигнал награды', () => {
  for (const interval of [80, 125])
    for (let level = 1; level <= LEVELS; level++) {
      const cells = layout(level),
        run = start(level),
        x = setup()
      x.state({ sound: true, music: true }, false, true, level)
      x.unlock()
      let tick = 85,
        elapsed = 0
      for (const id of deal(run, cells).slice(0, 18)) {
        elapsed += interval
        while (tick <= elapsed) {
          x.tick(tick / 1000)
          tick += 85
        }
        const time = elapsed / 1000
        x.context.advance(time)
        const had = run.bouquet,
          delivered = run.delivered
        const { fruit, slot, matched } = pick(run, cells, id)
        const stage = matched ? 3 : run.tray[slot - 1] === fruit ? 2 : 1
        const cue =
          !delivered && run.delivered
            ? 'order'
            : !had && run.bouquet
              ? 'flower'
              : cells[id].key
                ? 'key'
                : matched
                  ? 'match'
                  : 'tile'
        const before = x.context.oscillators.length
        x.play(cue, fruit, stage)
        const notes = x.context.oscillators.slice(before)
        assert.ok(notes[0]?.starts < time + 0.02, 'Нет ноты на уровне ' + level)
        const reward = { order: [392, 494, 587, 988], key: [784, 1175], flower: [880, 1175, 1480] }[cue]
        if (reward) assert.deepEqual(notesOf(notes.slice(-reward.length)), reward)
      }
    }
})
test('быстрые переходы не занимают слоты отменёнными нотами, остаётся место для тройки и заказа', () => {
  const prefs = { sound: true, music: true, effects: true }
  const x = setup()
  x.state(prefs, false, false, 2)
  x.unlock()
  // Синхронно, без onended между переходами. Считаем только неотменённые события.
  const pending = () => x.context.oscillators.filter((o) => o.ends > o.starts)
  for (let level = 1; level <= 500; level++) {
    x.state(prefs, false, true, level)
    const expected = composeGardenScore(level).events.filter(([at]) => at < 1.15)
    assert.deepEqual(
      notesOf(pending()),
      expected.map(([, midi]) => Math.round(440 * 2 ** ((midi - 69) / 12)))
    )
    assert.ok(pending().length <= MAX_VOICES - 9)
  }
  x.state(prefs, false, true, 16)
  const before = pending().length
  x.play('tile', 9, 1)
  x.play('tile', 9, 2)
  x.play('match', 9, 3)
  assert.ok(pending().length > before && pending().length <= MAX_VOICES - 4)
  x.play('order', 9, 3)
  assert.deepEqual(notesOf(pending().slice(-4)), [392, 494, 587, 988])
  for (let i = pending().length; i < MAX_VOICES; i++) x.play('ui')
  assert.equal(pending().length, MAX_VOICES)
  x.play('ui')
  assert.equal(pending().length, MAX_VOICES)
})
