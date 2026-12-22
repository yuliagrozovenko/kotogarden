import test from 'node:test'
import assert from 'node:assert/strict'
import {
  deal,
  layout,
  start,
  assist,
  complete,
  remaining,
  fresh,
  readSave,
  pick,
  timeLimit,
  LEVELS,
} from '../src/game.js'
import { advanceSky, burrOn, catchDrop, falling, clearBurr, starBonus } from '../src/sky.js'

function round(level) {
  const run = start(level),
    cells = layout(level),
    moves = deal(run, cells)
  function next() {
    const id = moves.shift()
    if (burrOn(run, cells) === id) clearBurr(run)
    const move = pick(run, cells, id)
    assert.ok(move)
    return advanceSky(run, cells, move.matched, false)
  }
  return { run, cells, moves, next }
}
test('звезда сохраняется, не дублируется при отмене и даёт бонус только за первую победу', () => {
  const { run, cells, moves, next } = round(1)
  while (!falling(run)) next()
  assert.equal(falling(run), 'star')
  assert.equal(catchDrop(run).kind, 'star')
  assert.equal(catchDrop(run), undefined)
  assert.equal(starBonus({ run, stars: [] }), 0)
  moves.unshift(run.previous.id)
  assert.ok(assist(run, cells, 'undo'))
  next()
  assert.equal(falling(run), undefined)
  const save = readSave(JSON.stringify({ ...fresh(), run }))
  assert.equal(save.run.sky.star, true)
  while (moves.length) next()
  const win = { ...save, run }
  assert.equal(starBonus(win), 5)
  complete(win)
  assert.equal(starBonus(win), 0)
})
test('часы возвращают до 8 секунд, не воскрешают партию и не увеличивают исходный лимит', () => {
  const { run, next } = round(11)
  run.timeLeft = timeLimit(run) - 11000
  while (falling(run) !== 'clock') next()
  const ended = structuredClone(run)
  ended.timeLeft = 0
  assert.equal(catchDrop(ended), undefined)
  const early = structuredClone(run)
  early.timeLeft = timeLimit(run) - 340
  assert.equal(catchDrop(early).extra, 340)
  assert.equal(early.timeLeft, timeLimit(run))
  assert.equal(catchDrop(run).extra, 8000)
  assert.equal(catchDrop(run), undefined)
})
test('репейник снимается салютом или тремя ходами, доступность доски сохраняется', () => {
  const { run, cells, next } = round(3)
  while (burrOn(run, cells) < 0) next()
  assert.equal(falling(run), 'bloom')
  const copy = structuredClone(run)
  assert.equal(catchDrop(copy).kind, 'bloom')
  assert.equal(burrOn(copy, cells), -1)
  for (let i = 0; i < 3; i++) advanceSky(run, cells, false, false)
  assert.equal(burrOn(run, cells), -1)
})
test('все 500 раздач проходимы при падениях, задание дня остаётся без событий', () => {
  let plants = 0
  for (let level = 1; level <= LEVELS; level++) {
    const { run, cells, moves, next } = round(level)
    if (timeLimit(run)) run.timeLeft = timeLimit(run)
    while (moves.length) {
      if (next() === 'burr') {
        plants++
        assert.ok(level >= 3 && burrOn(run, cells) >= 0)
      }
      if (falling(run)) assert.ok(catchDrop(run))
    }
    assert.equal(remaining(run), 0)
    assert.equal(falling(run), undefined)
    assert.equal(run.assists, 0)
  }
  assert.ok(plants >= 490)
  const daily = round(20261222)
  while (daily.moves.length) daily.next()
  assert.equal(daily.run.sky, undefined)
})
