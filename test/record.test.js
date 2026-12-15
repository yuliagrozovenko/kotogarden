import test from 'node:test'
import assert from 'node:assert/strict'
import { composeRecord } from '../src/score.js'
import { gardenRecord } from '../src/record.js'
import { bouquetTrail, chapterFirst, chapterLast, fresh, gardens, start } from '../src/game.js'

test('доступ к соло и дуэту для всех глав, включая 496–500, следует старому прогрессу', () => {
  const save = { ...fresh(), run: start(1) }
  assert.equal(gardenRecord(save, 0).unlocked, 1)
  for (const [page, name] of gardens.entries()) {
    const first = chapterFirst(page),
      last = chapterLast(page)
    const levels = bouquetTrail(save, page).levels
    assert.ok(levels.length > 0)
    if (page > 0) {
      save.stars = Array(first - 2).fill(3)
      const locked = gardenRecord(save, page)
      assert.equal(locked.available, false)
      assert.equal(locked.previousGoal, first - 1)
    }
    save.stars = Array(first - 1).fill(1)
    assert.equal(gardenRecord(save, page).available, true)
    assert.equal(gardenRecord(save, page).duet, false)
    save.stars = Array(last).fill(1)
    save.flowers = levels.slice(1)
    assert.equal(gardenRecord(save, page).duet, false)
    assert.equal(gardenRecord(save, page).next, levels[0])
    save.flowers = levels.slice()
    const before = structuredClone(save)
    const all = gardenRecord(save, page)
    assert.equal(all.duet, true)
    assert.equal(all.name, name)
    assert.equal(all.picked, all.total)
    assert.ok(all.unlocked <= gardens.length)
    assert.deepEqual(save, before)
    save.flowers = []
  }
})
test('34 разные миниатюры, в дуэте вступает ответ, каденция помещается внутри записи', () => {
  const melodies = new Set()
  for (const page of gardens.keys()) {
    const solo = composeRecord(page, false),
      duet = composeRecord(page, true)
    const lead = solo.events.filter((note) => note[5] === 'lead')
    melodies.add(JSON.stringify(lead.map(([at, midi]) => [at, midi])))
    assert.equal(solo.duration, duet.duration)
    assert.deepEqual(
      solo.events,
      duet.events.filter((note) => note[5] !== 'echo')
    )
    assert.equal(duet.events.length, solo.events.length + 8)
    let previous = 0
    for (const [at, midi, length, amp] of duet.events) {
      assert.ok(at >= previous && Number.isSafeInteger(midi) && midi >= 36 && midi <= 90)
      assert.ok(length > 0.06 && at + length <= duet.duration && amp > 0 && amp <= 0.15)
      previous = at
    }
  }
  assert.equal(melodies.size, gardens.length)
})
