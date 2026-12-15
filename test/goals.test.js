import test from 'node:test'
import assert from 'node:assert/strict'
import { assist, deal, fresh, layoutForRun, LEVELS, pick, remaining, start } from '../src/game.js'
import { levelPlan, openTriple } from '../src/goals.js'
import { beforeFlowers } from './legacy.js'

test('План показывает живой заказ, букет и преграды этой партии, не меняя сохранение', () => {
  const save = { ...fresh(), stars: Array(179).fill(3), run: start(180) }
  const r = save.run
  const cells = layoutForRun(r)
  const before = JSON.stringify(save)
  const plan = levelPlan(r, cells, save)
  assert.equal(plan.order.fruit, r.target)
  assert.equal(plan.order.state, 'active')
  assert.equal(plan.bouquet.state, 'active')
  assert.deepEqual(
    plan.terrain.map((t) => t.kind),
    ['leaves', 'vines', 'frost', 'lock']
  )
  assert.equal(JSON.stringify(save), before)
  const ids = deal(r, cells)
  let madeOrder = false
  let madeBouquet = false
  for (const id of ids) {
    assert.ok(pick(r, cells, id))
    const after = levelPlan(r, cells, save)
    if (r.delivered) {
      assert.equal(after.order.state, 'ready')
      madeOrder = true
    }
    if (r.bouquet) {
      assert.equal(after.bouquet.state, 'ready')
      madeBouquet = true
    }
    if (madeOrder && madeBouquet) break
  }
  assert.ok(madeOrder && madeBouquet)
  assert.ok(assist(r, cells, 'shuffle'))
  assert.ok(levelPlan(r, cells, save).terrain.every((t) => ['layers', 'leaves'].includes(t.kind)))
  save.stars.push(3)
  save.flowers = [180]
  assert.equal(levelPlan(r, cells, save).order.state, 'repeat')
  assert.equal(levelPlan(r, cells, save).bouquet.state, 'owned')
})

test('У старой партии нет новых целей, дневная награда отделена от букета', () => {
  const old = structuredClone(beforeFlowers)
  assert.equal(levelPlan(old.run, layoutForRun(old.run), old).bouquet, null)
  const day = start(20261215)
  const cells = layoutForRun(day)
  const save = fresh()
  const plan = levelPlan(day, cells, save)
  assert.equal(plan.daily, true)
  assert.equal(plan.dailyReward, true)
  assert.equal(plan.order, null)
  assert.equal(plan.bouquet, null)
  save.daily = day.level
  assert.equal(levelPlan(day, cells, save).dailyReward, false)
  const final = start(500)
  assert.ok(levelPlan(final, layoutForRun(final), save).terrain.some(({ kind }) => kind === 'soil'))
  assert.ok(levelPlan(final, layoutForRun(final), save).terrain.some(({ kind }) => kind === 'seal'))
  assert.equal(openTriple(final, layoutForRun(final), 7), null)
})

test('Подсказка считает свободные места до совпадения, а не после него', () => {
  const tray = [0, 0, 1, 2, 3, 4]
  const run = { level: 1, tray, board: [1, 1, 5, 5, 5, -1], previous: null, assists: 0, mixes: 0 }
  const cells = run.board.map(() => ({ above: [] }))
  assert.equal(openTriple(run, cells, 7), null, 'две плитки не помещаются на одно место')
  assert.deepEqual(openTriple(run, cells, 8), { fruit: 1, held: 1, ids: [0, 1] })
  run.board[5] = 0
  assert.deepEqual(openTriple(run, cells, 7), { fruit: 0, held: 2, ids: [5] })
  const before = structuredClone(run)
  assert.equal(pick(run, cells, 5, 7).matched, true)
  assert.equal(run.tray.length, 4)
  assert.ok(assist(run, cells, 'undo', 7))
  assert.deepEqual(run.tray, before.tray)
  assert.deepEqual(run.board, before.board)
  cells[5].above = [0]
  assert.equal(openTriple(run, cells, 7), null, 'закрытая плитка не выдаётся подсказкой')
})

test('На всех 500 раскладках любая показанная тройка снимается обычными ходами', () => {
  let checked = 0
  for (let n = 1; n <= LEVELS; n++) {
    const run = start(n)
    const cells = layoutForRun(run)
    const route = deal(run, cells)
    for (const [i, id] of route.entries()) {
      if (i % 5 === 0) {
        const before = JSON.stringify(run)
        for (const capacity of [7, 8]) {
          const hint = openTriple(run, cells, capacity)
          assert.equal(JSON.stringify(run), before)
          if (!hint) continue
          const trial = structuredClone(run)
          assert.ok(hint.ids.length <= capacity - trial.tray.length)
          const steps = hint.ids.map((id) => pick(trial, cells, id, capacity))
          assert.ok(steps.every(Boolean), 'каждая подсвеченная плитка должна быть доступна')
          assert.equal(steps.at(-1).matched, true)
          assert.equal(remaining(trial), remaining(run) - 1)
          checked++
        }
      }
      assert.ok(pick(run, cells, id))
    }
  }
  assert.ok(checked >= 3000)
})
