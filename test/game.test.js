import { beforeFlowers, beforeVines } from './legacy.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  LEVELS,
  LEGACY_LEVELS,
  chapterFirst,
  chapterLast,
  chapterBouquets,
  canPlace,
  alternateLook,
  withLook,
  gardens,
  bouquetTrail,
  traits,
  layout,
  layoutForRun,
  fresh,
  start,
  free,
  pick,
  assist,
  deal,
  remaining,
  complete,
  readSave,
  trayCapacity,
  nextSlot,
  buySlot,
  prepareGarden,
  timeLimit,
  formatTime,
} from '../src/game.js'

test('Стартовая музыка, доступные места, покупка и уже оплаченный золотой лоток', () => {
  const s = fresh()
  assert.equal(s.music, true)
  assert.equal(trayCapacity(s), 5)
  assert.equal(trayCapacity(s, true), 8)
  assert.equal(nextSlot(s, true), null)
  assert.equal(buySlot(s, 6, true), false)
  assert.equal(buySlot(s, 7), false)
  assert.equal(buySlot(s, 6), true)
  assert.equal(s.coins, 25)
  assert.equal(buySlot(s, 6), false)
  assert.equal(buySlot(s, 7), false)
  assert.equal(s.coins, 25)
  const restored = readSave(JSON.stringify(s))
  assert.equal(trayCapacity(restored), 6)
  restored.coins = 140
  assert.equal(buySlot(restored, 7), true)
  assert.equal(restored.coins, 0)
  assert.equal(nextSlot(restored), null)
  s.stars = Array(8).fill(3)
  assert.equal(trayCapacity(s), 7)
  assert.equal(nextSlot(s), null)
})

test('Гарантированный путь не требует покупки мест ни на одном из 500 уровней', () => {
  const s = fresh()
  for (let level = 1; level <= LEVELS; level++) {
    s.run = start(level)
    const capacity = trayCapacity(s)
    assert.equal(capacity, level <= 3 ? 5 : level <= 8 ? 6 : 7)
    const cells = layoutForRun(s.run)
    for (const id of deal(s.run, cells)) {
      assert.ok(pick(s.run, cells, id, capacity), 'уровень ' + level)
      assert.ok(s.run.tray.length < capacity)
    }
    assert.ok(complete(s))
  }
})

test('Старая партия, отмена, выключенная музыка и сохранение времени', () => {
  const s = fresh()
  delete s.traySlots
  s.music = false
  const cells = layout(1)
  const partial = structuredClone(s)
  for (const id of [0, 1, 2, 3]) assert.ok(pick(partial.run, cells, id))
  const daily = { ...partial, run: start(20261222), savedCampaign: structuredClone(partial.run) }
  prepareGarden(partial)
  prepareGarden(daily)
  assert.equal(trayCapacity(partial), 7)
  assert.equal(daily.savedCampaign.legacyTray, true)
  for (const f of [0, 1, 2, 5, 6, 4]) {
    const id = s.run.board.findIndex((fruit, i) => fruit === f && free(cells, s.run.board, i))
    assert.ok(pick(s.run, cells, id))
  }
  const legacy = readSave(JSON.stringify(s))
  prepareGarden(legacy)
  assert.equal(legacy.music, false)
  assert.equal(trayCapacity(legacy), 7)
  assert.ok(assist(legacy.run, cells, 'undo', trayCapacity(legacy)))
  assert.equal(legacy.run.tray.length, 5)
  legacy.run = start(1)
  assert.equal(trayCapacity(legacy), 5)
  assert.equal(timeLimit(start(10)), 0)
  legacy.run = start(20261222)
  assert.equal(timeLimit(legacy.run), 0)
  assert.equal(trayCapacity(legacy), 7)
  legacy.run = start(11)
  legacy.stars = Array(10).fill(3)
  assert.equal(formatTime(timeLimit(legacy.run)), '2:30')
  assert.equal(formatTime(1), '0:01')
  for (const left of [0, 13291, null, -1, 9999999]) {
    legacy.run.timeLeft = left
    const saved = readSave(JSON.stringify(legacy))
    prepareGarden(saved)
    assert.equal(saved.run.timeLeft, left === 0 || left === 13291 ? left : undefined)
  }
})

function solve(r, cells) {
  const copy = [...r.board]
  const order = deal(r, cells)
  assert.deepEqual(r.board, copy)
  for (const id of order) {
    assert.ok(pick(r, cells, id), 'решение упёрлось в закрытую плитку или полный лоток')
    assert.ok(r.tray.length < 7)
  }
  assert.equal(remaining(r), 0)
}
test('Букет дают один раз за каждую из 34 глав, независимо от заказа и цветов на поле', () => {
  const save = fresh()
  for (const [page] of gardens.entries()) {
    const level = chapterLast(page)
    save.stars = Array(level - 1).fill(1)
    assert.equal(chapterBouquets(save), page)
    save.run = start(level)
    const cells = layout(level)
    assert.ok(assist(save.run, cells, 'shuffle'))
    solve(save.run, cells)
    assert.ok(complete(save))
    assert.equal(chapterBouquets(save), page + 1)
    assert.equal(complete(save).coins, 0)
    assert.equal(chapterBouquets(save), page + 1)
  }
  assert.equal(save.flowers, undefined)
  assert.equal(chapterBouquets(save), 34)
  for (const n of [1, 20261215]) {
    const other = fresh()
    other.run = start(n)
    solve(other.run, layout(n))
    assert.ok(complete(other))
    assert.equal(chapterBouquets(other), 0)
  }
})
test('Старое сохранение, любой порядок украшений, лимит мест и повреждённый декор', () => {
  const legacy = { ...fresh(), stars: Array(15).fill(1), flowers: [5], music: true, hideEffect: true }
  assert.deepEqual(readSave(JSON.stringify(legacy)), legacy)
  for (const id of ['l', 'b', 'f']) {
    assert.equal(canPlace(fresh(), id), false)
    assert.equal(canPlace(legacy, id), true)
    for (const other of ['l', 'b', 'f']) {
      assert.equal(canPlace({ ...legacy, glade: id }, other), false)
      assert.equal(canPlace({ ...legacy, glade: id, stars: Array(30).fill(1) }, other), other !== id)
    }
  }
  for (const id of ['', '__proto__', 'll', false, ['l']]) assert.equal(canPlace(legacy, id), false)
  for (const [glade, valid] of [
    ['bfl', 'b'],
    ['ll', 'l'],
    ['?f', 'f'],
    ['invalid', ''],
    [null, ''],
    [{}, ''],
  ])
    assert.deepEqual(readSave({ ...legacy, glade }), { ...legacy, glade: valid })
  const dense = { ...legacy, stars: Array(45).fill(2), glade: 'fbl' }
  assert.deepEqual(readSave(JSON.stringify(dense)), dense)
  assert.equal(readSave({ ...dense, stars: [0] }), null)
})

test('Смена стиля обратима только для установленного предмета и не затрагивает кампанию', () => {
  const snapshot = { ...fresh(), stars: Array(30).fill(2), glade: 'bf', flowers: [5], sound: false }
  assert.equal(alternateLook(snapshot, 'b'), false)
  assert.equal(withLook(snapshot, 'l', true), undefined)
  assert.equal(withLook(snapshot, 'b', false), undefined)
  assert.equal(withLook(snapshot, 'b', 'false'), undefined)
  assert.equal(withLook(snapshot, 'b', true), 'b')
  const styled = { ...snapshot, gladeLooks: 'b' }
  assert.deepEqual(readSave(JSON.stringify(styled)), styled)
  assert.equal(alternateLook(styled, 'b'), true)
  assert.equal(withLook(styled, 'b', true), undefined)
  assert.equal(withLook(styled, 'b', false), '')
  assert.equal(withLook(styled, 'f', true), 'fb')
  assert.deepEqual(readSave(JSON.stringify(snapshot)), snapshot)
})
test('Повреждённые или неоткрытые внешние виды отбрасываются без потери прогресса и настроек', () => {
  const profile = { ...fresh(), stars: Array(15).fill(1), glade: 'f', coins: 28, music: true, flowers: [7] }
  for (const raw of ['l', ['f'], null, 2, { style: 'f' }, 'fxxx', 'lll'])
    assert.deepEqual(readSave({ ...profile, gladeLooks: raw }), profile)
  for (const raw of ['lff', 'bf?', 'ff'])
    assert.deepEqual(readSave({ ...profile, gladeLooks: raw }), { ...profile, gladeLooks: 'f' })
  assert.deepEqual(readSave({ ...profile, glade: 'lfl', gladeLooks: 'lf' }), {
    ...profile,
    glade: 'l',
    gladeLooks: 'l',
  })
})
test('Все уровни и 365 ежедневных задач решаются без бонусов', () => {
  const levels = Array.from({ length: LEVELS }, (_, i) => i + 1)
  for (let d = 1; d <= 365; d++) {
    const date = new Date(Date.UTC(2027, 0, d))
    levels.push(Number(date.toISOString().slice(0, 10).replaceAll('-', '')))
  }
  for (const level of levels) {
    const run = start(level)
    assert.equal(run.board.length % 3, 0)
    solve(run, layout(level))
  }
})
test('Закрытые, повторные и неверные ходы не меняют игру, отмена возвращает тройку', () => {
  const r = start(1),
    c = layout(1)
  const ids = deal(r, c)
  assert.equal(
    pick(
      r,
      c,
      c.findIndex((x) => x.above.length)
    ),
    null
  )
  assert.equal(pick(r, c, 999), null)
  pick(r, c, ids[0])
  assert.equal(pick(r, c, ids[0]), null)
  pick(r, c, ids[1])
  const tray = [...r.tray]
  assert.equal(pick(r, c, ids[2]).matched, true)
  assert.deepEqual(r.tray, [])
  assert.ok(assist(r, c, 'undo'))
  assert.deepEqual(r.tray, tray)
  assert.equal(assist(r, c, 'undo'), false)
})
test('Перемешивание сохраняет состав, учитывает заполненный лоток, магия снимает ровно тройку', () => {
  for (let l = 1; l <= LEVELS; l++) {
    const r = start(l),
      c = layout(l)
    for (let i = 0; i < 6; i++)
      pick(
        r,
        c,
        c.findIndex((_, j) => free(c, r.board, j))
      )
    const n = remaining(r),
      items = [...r.board].sort()
    assert.ok(assist(r, c, 'shuffle'))
    assert.deepEqual([...r.board].sort(), items)
    assert.ok(assist(r, c, 'magic'))
    assert.equal(remaining(r), n - 1)
    assist(r, c, 'shuffle')
    solve(r, c)
  }
})
test('Прогресс восстанавливается, повторная победа не даёт вторую награду', () => {
  const s = fresh()
  solve(s.run, layout(1))
  assert.equal(complete(s).coins, 30)
  assert.equal(complete(s).coins, 0)
  assert.deepEqual(readSave(JSON.stringify(s)), s)
  s.run = start(20261212)
  solve(s.run, layout(20261212))
  assert.equal(complete(s).coins, 60)
  assert.equal(complete(s).coins, 0)
  assert.deepEqual(readSave(JSON.stringify(s)), s)
  s.run.board[3] = 4
  assert.equal(readSave(s), null)
  assert.equal(readSave('{'), null)
})
test('У каждой карты собственная геометрия, все заказы достижимы, награды однократны', () => {
  const geometry = new Set()
  const s = fresh()
  for (let n = 1; n <= LEVELS; n++) {
    const c = layout(n),
      r = start(n)
    const shape = JSON.stringify(c.map((t) => [t.x, t.y, t.z]))
    assert.ok(!geometry.has(shape), 'дубликат геометрии ' + n)
    geometry.add(shape)
    s.run = r
    const solution = deal(r, c)
    for (const id of solution) {
      assert.ok(pick(r, c, id))
      if (id % 11 === 0) assert.ok(readSave(JSON.stringify(s)), 'нельзя восстановить ' + n)
    }
    if (r.target !== undefined) assert.ok(r.delivered)
    const result = complete(s)
    assert.equal(result.coins, r.delivered ? 45 : 30)
    assert.equal(!!result.gift, n % 5 === 0)
    const before = JSON.stringify(s)
    complete(s)
    assert.equal(JSON.stringify(s), before)
  }
  assert.equal(geometry.size, LEVELS)
  assert.ok(JSON.stringify(s).length < 4000)
})

test('Замок открывается ключом и возвращается при отмене, перемешивание снимает преграды', () => {
  const c = layout(180),
    r = start(180),
    ids = deal(r, c)
  const lock = c.findIndex((t, i) => t.requires !== undefined && free(c, r.board, i))
  assert.ok(lock >= 0)
  assert.equal(pick(r, c, lock), null)
  assert.ok(pick(r, c, ids[0]))
  assert.ok(assist(r, c, 'undo'))
  assert.equal(pick(r, c, lock), null)
  assert.ok(pick(r, c, ids[0]))
  assert.ok(pick(r, c, lock))
  const ice = c.findIndex((t) => t.frost === 4)
  assert.ok(ice >= 0)
  const saved = fresh()
  saved.stars = Array(179).fill(3)
  saved.run = r
  assert.ok(readSave(JSON.stringify(saved)))
  assert.ok(assist(r, c, 'shuffle'))
  solve(r, c)
})
test('Восстановление хода не позволяет изменить статус заказа при отмене', () => {
  const save = fresh()
  save.stars = [3, 3]
  save.run = start(3)
  const cells = layout(3)
  const ids = deal(save.run, cells)
  assert.ok(pick(save.run, cells, ids[0]))
  assert.deepEqual(readSave(JSON.stringify(save)), save)
  save.run.previous.delivered = true
  assert.equal(readSave(save), null)
})

test('букеты и лоза достижимы, отмена возвращает цветок и повтор не удваивает подарок', () => {
  let count = 0
  for (let level = 4; level <= LEGACY_LEVELS; level++) {
    const cells = layout(level)
    if (!cells.some((c) => c.bud)) continue
    count++
    const s = fresh()
    s.stars = Array(level - 1).fill(3)
    const r = (s.run = start(level)),
      path = deal(r, cells)
    let once = false
    for (const i of path) {
      assert.ok(pick(r, cells, i))
      if (!once && r.bouquet) {
        once = true
        assert.ok(assist(r, cells, 'undo'))
        assert.ok(!r.bouquet)
        assert.ok(pick(r, cells, i))
        assert.ok(r.bouquet)
        assert.ok(readSave(JSON.stringify(s)))
      }
    }
    assert.equal(complete(s).bouquet, true)
    assert.equal(complete(s).bouquet, false)
    assert.deepEqual(s.flowers, [level])
  }
  assert.ok(count >= 120)
})

test('Маршрут за букетами открывается после главы и не вытесняет задание дня', () => {
  const s = { ...fresh(), stars: Array(14).fill(3), run: start(15), flowers: [5, 8, 10] }
  assert.equal(bouquetTrail(s, 0).next, undefined)
  s.stars.push(2)
  assert.equal(bouquetTrail(s, 0).next, 4)
  assert.equal(bouquetTrail(s, 1).next, undefined)
  s.run = start(4)
  assert.equal(bouquetTrail(s, 0).next, 7)
  s.savedCampaign = s.run
  s.run = start(20261215)
  const before = structuredClone(s)
  assert.equal(bouquetTrail(s, 0).next, undefined)
  assert.deepEqual(s, before)
})

test('Каждая глава ведёт по пропущенным букетам без повторных звёзд, монет и подарков', () => {
  const s = { ...fresh(), stars: Array(LEVELS).fill(3) }
  for (let page = 0; page < gardens.length; page++) {
    const end = chapterLast(page)
    s.run = start(end)
    for (let n = chapterFirst(page); n <= end; n++) {
      if (!traits(n).bloom) continue
      assert.equal(bouquetTrail(s, page).next, n)
      s.run = start(n)
      solve(s.run, layout(n))
      const result = complete(s)
      assert.ok(result.bouquet)
      assert.equal(result.gift, undefined)
      assert.equal(result.coins, 0)
      assert.ok(readSave(JSON.stringify(s)))
    }
    assert.deepEqual(bouquetTrail(s, page).missing, [])
    assert.equal(bouquetTrail(s, page).next, undefined)
  }
  assert.equal(
    s.flowers.length,
    Array.from({ length: LEVELS }, (_, i) => traits(i + 1).bloom).filter(Boolean).length
  )
  assert.equal(s.boosters.undo, 3 + s.flowers.length)
  assert.equal(s.coins, 100)
})

test('Старая партия после последнего цветка сохраняет прогресс и отмену без новой награды', () => {
  const save = readSave(JSON.stringify(beforeFlowers))
  assert.deepEqual(save, beforeFlowers)
  const cells = layoutForRun(save.run)
  assert.ok(cells.every((c) => !c.bud && !c.vines))
  assert.ok(assist(save.run, cells, 'undo'))
  assert.deepEqual(save.run.tray, [4, 1, 1])
  assert.ok(pick(save.run, cells, 32))
  assert.deepEqual(save.run.board, beforeFlowers.run.board)
  assert.equal(save.run.bouquet, undefined)
  assert.deepEqual(readSave(JSON.stringify(save)), save)
  const freshRun = start(4)
  const newCells = layoutForRun(freshRun)
  for (const id of [40, 37, 43, 32]) assert.ok(pick(freshRun, newCells, id))
  assert.equal(freshRun.bouquet, true)
  assert.ok(assist(freshRun, newCells, 'undo'))
  assert.equal(freshRun.bouquet, false)
  assert.deepEqual(readSave(JSON.stringify({ ...save, run: freshRun }))?.run, freshRun)
})

test('Во время задания дня можно восстановить старую кампанию с ходом на месте будущей лозы', () => {
  const daily = { ...beforeVines, savedCampaign: beforeVines.run, run: start(20261215) }
  const save = readSave(JSON.stringify(daily))
  assert.deepEqual(save, daily)
  const old = save.savedCampaign
  const cells = layoutForRun(old)
  assert.ok(assist(old, cells, 'undo'))
  assert.ok(pick(old, cells, 32))
  assert.deepEqual(old.board, beforeVines.run.board)
  const modern = start(15)
  assert.equal(pick(modern, layoutForRun(modern), 32), null)
  // Преграды современных партий проверяются и при восстановлении последнего хода.
  const impossible = structuredClone(beforeVines)
  impossible.run.bouquet = false
  assert.equal(readSave(impossible), null)
})
