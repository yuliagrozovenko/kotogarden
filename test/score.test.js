import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { LEVELS, today } from '../src/game.js'
import { songs, songFor } from '../src/songs.js'
import { composeGardenScore } from '../src/score.js'

const lead = ({ events }) => events.filter((event) => event[5] === 'lead')
const pitches = (part) => part.map((event) => event[1] - part[0][1]).join(',')
const offsets = (part, step) => part.map((event) => Math.round(event[0] / step)).join(',')
const digest = (score) => createHash('sha256').update(JSON.stringify(score.events)).digest('hex')

test('50 десятков с собственными узнаваемыми запевами и сменой солиста', () => {
  assert.equal(songs.length, 50)
  const hooks = new Set()
  for (const [index, song] of songs.entries()) {
    const first = index * 10 + 1
    const base = composeGardenScore(first)
    const opening = (s) => lead(s).filter((e) => e[0] < s.bar)
    for (const bar of song.slice(5)) assert.equal(bar.length, base.meter)
    hooks.add(pitches(opening(base)) + ' / ' + offsets(opening(base), base.step))
    if (index) assert.notEqual(song[4], songs[index - 1][4])
    for (let n = first; n < first + 10; n++) {
      assert.equal(songFor(n), song)
      const s = composeGardenScore(n)
      assert.deepEqual(opening(s), opening(base))
      assert.ok(lead(s).every((e) => e[7] === song[4]))
    }
  }
  assert.equal(hooks.size, 50)
  assert.equal(songFor(501), undefined)
})

test('500 пьес уникальны по слышимым нотам, транспозиционно-независимой мелодии и ритму', () => {
  const full = new Set()
  const melody = new Set()
  const rhythm = new Set()
  const styles = new Map()
  let previous
  for (let id = 1; id <= LEVELS; id++) {
    const score = composeGardenScore(id)
    const notes = lead(score)
    const opening = notes.filter((event) => event[0] < score.bar * 2)
    const intro = [pitches(opening), offsets(opening, score.step)]
    if (previous) {
      // Соседние карты расходятся уже в первых двух тактах, а не только в теге или в финале.
      assert.notEqual(intro[0], previous[0], 'первые ноты ' + id)
      assert.notEqual(intro[1], previous[1], 'первый ритм ' + id)
    }
    previous = intro
    full.add(digest(score))
    melody.add(pitches(notes))
    rhythm.add(offsets(notes, score.step))
    const group = Math.floor((id - 1) / 10)
    assert.equal(styles.get(group) ?? score.family, score.family)
    styles.set(group, score.family)
  }
  assert.equal(full.size, LEVELS)
  assert.equal(melody.size, LEVELS)
  assert.equal(rhythm.size, LEVELS)
  assert.equal(styles.size, 50)
  assert.equal(new Set(styles.values()).size, 7)
  const meters = [1, 16, 106].map((id) => {
    const score = composeGardenScore(id)
    return score.events
      .filter((e) => e[0] < score.bar && e[5] !== 'lead')
      .map((e) => [Math.round(e[0] / score.step), e[5]])
  })
  assert.equal(new Set(meters.map((x) => JSON.stringify(x))).size, 3)
})

test('гармоническое разрешение, слышимый диапазон и запас звуковых голосов во всех циклах', () => {
  const wrap = (number) => ((number % 12) + 12) % 12
  const major = [0, 2, 4, 5, 7, 9, 11]
  const modes = {
    path: [0, 2, 3, 5, 7, 9, 10],
    stream: [0, 2, 3, 5, 7, 9, 10],
    lantern: [0, 2, 3, 5, 7, 8, 10],
  }
  let max = 0
  for (let id = 1; id <= LEVELS; id++) {
    const score = composeGardenScore(id)
    const notes = lead(score)
    const tonic = notes.find((event) => event[0] >= score.bar * 7 - 1e-8)
    const leading = notes[notes.indexOf(tonic) - 1]
    assert.equal(tonic[1] % 12, score.key % 12, 'тоника ' + id)
    assert.equal(tonic[1] - leading[1], 1, 'ведущий тон ' + id)
    assert.equal(notes.at(-1)[1] % 12, score.key % 12)
    assert.ok(notes.slice(1).every((note, i) => Math.abs(note[1] - notes[i][1]) <= 12))
    assert.ok(notes.every((note) => 55 <= note[1] && note[1] <= 84))
    assert.equal(score.starts.length, 8)
    const scale = modes[score.family] || major
    for (let b = 0; b < score.starts.length; b++) {
      const chord = score.chords[b]
      assert.equal(score.events[score.starts[b]][0], b * score.bar)
      const allowed = [0, 2, 4].map((interval) => {
        const index = (chord + interval) % 7
        return index === 6 && chord === 4 ? 11 : scale[index]
      })
      const set = score.events.slice(score.starts[b], score.starts[b + 1])
      for (const [at, midi, duration, volume, wave, part] of set) {
        assert.ok(duration > 0.08 && at >= 0 && at + duration + 0.015 < (b + 1) * score.bar)
        assert.ok(Number.isInteger(midi) && midi >= 38 && midi <= 94)
        const noise = part === 'shaker' || part === 'rim'
        assert.ok(
          volume > 0 &&
            volume < 0.2 &&
            (noise || part === 'lead' ? wave === 'custom' : ['sine', 'triangle'].includes(wave))
        )
        if (!noise && part !== 'lead' && part !== 'kick')
          assert.ok(allowed.includes(wrap(midi - score.key)), 'аккорд ' + id + ':' + b)
        const from = at - 0.19
        max = Math.max(max, score.events.filter((e) => e[0] <= at && e[0] + e[2] + 0.015 >= from).length)
      }
    }
    assert.ok(score.events.every((e, i, all) => i === 0 || all[i - 1][0] <= e[0]))
    assert.ok(score.events.filter((e) => !['kick', 'shaker', 'rim'].includes(e[5])).length <= 80)
    assert.ok(score.events.length <= 140)
    assert.ok(score.events.filter((e) => e[0] < 1.15).length <= 14)
    assert.ok(score.duration - (notes.at(-1)[0] + notes.at(-1)[2]) >= 0.45)
  }
  assert.ok(max <= 10, 'оставляем запас для эффектов: ' + max)
})

test('ритм во всех темах, включая задание дня, меняется по фразам и не перебивает конец петли', () => {
  for (let id = 1; id <= LEVELS + 1; id++) {
    const s = composeGardenScore(id)
    assert.ok(s.step >= 0.24 && s.step <= 0.3)
    const bars = s.starts.map((from, i) =>
      s.events.slice(from, s.starts[i + 1]).filter((e) => ['kick', 'shaker', 'rim'].includes(e[5]))
    )
    for (const [n, bar] of bars.entries()) {
      assert.equal(bar[0][0], s.bar * n)
      assert.equal(bar[0][5], 'kick')
      if (n < 7) assert.ok(bar.some((e) => e[5] === 'shaker') && bar.some((e) => e[5] === 'rim'))
    }
    assert.ok(bars[3].length > bars[7].length)
    assert.ok(bars[7].every((e) => e[0] + e[2] < s.duration - 0.45))
  }
})

test('порядок посещения, повтор карты и отдельное семейство дневного задания', () => {
  const day = today(new Date(2027, 8, 6, 12))
  const ids = [1, 22, 180, 181, 241, 500, day]
  const signatures = new Map(ids.map((id) => [id, digest(composeGardenScore(id))]))
  for (const id of [...ids.toReversed(), ...ids])
    assert.equal(digest(composeGardenScore(id)), signatures.get(id))
  assert.equal(composeGardenScore(day).family, 'daily')
  assert.notEqual(digest(composeGardenScore(day)), digest(composeGardenScore(1)))
  assert.equal(digest(composeGardenScore(undefined)), signatures.get(1))
})
