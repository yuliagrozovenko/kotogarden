import test from 'node:test'
import assert from 'node:assert/strict'
import { createAudio, MAX_VOICES } from '../src/audio.js'

class Param {
  value = 0
  levels = []
  canceled = []
  setValueAtTime(value) {
    this.value = value
  }
  exponentialRampToValueAtTime() {}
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

function setup() {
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
    (id) => timers.delete(id)
  )
  return { context, timers, opened: () => opened, ...api }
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
  assert.ok(x.context.oscillators.some((osc) => osc.ends >= 1))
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
