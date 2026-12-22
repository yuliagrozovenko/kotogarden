import { createHash } from 'node:crypto'
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  assist,
  blocked,
  blockers,
  bouquetTrail,
  chapterFirst,
  chapterLast,
  complete,
  deal,
  fresh,
  gardens,
  layout,
  layoutForRun,
  LEGACY_LEVELS,
  LEVELS,
  pick,
  readSave,
  season,
  start,
  traits,
} from '../src/game.js'

function geometry(cells) {
  const signatures = []
  // Считаем поворот, отражение и сдвиг той же геометрией.
  for (const swap of [false, true])
    for (const a of [-1, 1])
      for (const b of [-1, 1]) {
        const points = cells.map(({ x, y, z }) => (swap ? [y * a, x * b, z] : [x * a, y * b, z]))
        const left = Math.min(...points.map(([x]) => x))
        const top = Math.min(...points.map(([, y]) => y))
        signatures.push(
          points
            .map(([x, y, z]) => [x - left, y - top, z].join())
            .sort()
            .join(';')
        )
      }
  return signatures.sort()[0]
}

test('В 22 новых главах 320 неповторяющихся силуэтов, преграды доступны и есть путь без помощников', () => {
  const shapes = new Set(Array.from({ length: LEGACY_LEVELS }, (_, i) => geometry(layout(i + 1))))
  const types = { soil: 0, seal: 0, vines: 0, ice: 0 }
  let six = 0
  for (let n = LEGACY_LEVELS + 1; n <= LEVELS; n++) {
    const s = { ...fresh(), stars: Array(n - 1).fill(3), run: start(n) }
    const cells = layoutForRun(s.run)
    const shape = geometry(cells)
    const t = traits(n)
    assert.ok(!shapes.has(shape), 'повтор поля на ' + n)
    assert.ok(cells.length >= 33 && cells.length <= 78)
    assert.ok(season(n) >= 0 && season(n) <= 3)
    shapes.add(shape)
    const path = deal(s.run, cells)
    const order = new Map(path.map((id, step) => [id, step]))
    if (t.soil) assert.ok(cells.some((c) => c.soil))
    if (t.seal) assert.ok(cells.some((c) => c.seal))
    if (t.ice) assert.ok(cells.some((c) => c.frost))
    let maxWaiting = 0
    for (const [i, c] of cells.entries()) {
      if (c.z === 5) six++
      if (c.soil) {
        types.soil++
        for (const j of c.soil) {
          const neighbor = cells[j]
          assert.ok(order.get(j) < order.get(i))
          assert.equal(c.z, neighbor.z)
          assert.equal(Math.abs(c.x - neighbor.x) + Math.abs(c.y - neighbor.y), 1)
        }
      }
      if (c.seal) {
        types.seal++
        assert.ok(order.get(c.seal.key) < order.get(i))
        assert.equal(cells[c.seal.key].sealKey, c.seal.number)
      }
      if (c.vines) types.vines++
      if (c.frost) types.ice++
    }
    const visible = new Set()
    for (const [turn, id] of path.entries()) {
      if (t.soil || t.seal)
        for (let i = 0; i < cells.length; i++) {
          const mark = blocked(s.run, cells, i)
          if (mark === 'soil' || mark === 'seal') visible.add(mark)
        }
      assert.ok(pick(s.run, cells, id), 'непроходимый ход ' + n + '/' + turn)
      maxWaiting = Math.max(maxWaiting, s.run.tray.length)
      assert.ok(readSave(JSON.stringify(s)), 'не загрузился ход ' + n + '/' + turn)
    }
    assert.ok(maxWaiting <= 6)
    if (t.soil) assert.ok(visible.has('soil'), 'скрытая грядка на ' + n)
    if (t.seal) assert.ok(visible.has('seal'), 'скрытая печать на ' + n)
    const result = complete(s)
    assert.equal(result.stars, 3)
    assert.equal(!!result.tip, t.order)
    assert.equal(result.bouquet, t.bloom)
    assert.ok(readSave(JSON.stringify(s)))
  }
  assert.equal(LEVELS, 500)
  assert.equal(gardens.length, 34)
  assert.ok(six > 0)
  assert.ok(
    Object.values(types).every((count) => count > 300),
    JSON.stringify(types)
  )
  for (let p = 12; p < gardens.length; p++) {
    const first = chapterFirst(p)
    const last = chapterLast(p)
    assert.ok(traits(first).opener)
    assert.ok(traits(last).boss)
    assert.ok(layout(first).length < layout(last).length, 'финал должен быть больше: глава ' + (p + 1))
  }
})

test('Последняя глава из пяти карт, расширение открывается после 180, новая партия не теряется в дневной', () => {
  const locked = { ...fresh(), stars: Array(179).fill(3), run: start(181) }
  assert.equal(readSave(JSON.stringify(locked)), null)
  locked.stars.push(3)
  assert.ok(readSave(JSON.stringify(locked)))
  const final = {
    ...fresh(),
    stars: Array(500).fill(3),
    flowers: [496],
    run: start(500),
  }
  assert.equal(chapterFirst(33), 496)
  assert.equal(chapterLast(33), 500)
  assert.equal(bouquetTrail(final, 33).next, 497)
  final.savedCampaign = final.run
  final.run = start(20261215)
  assert.deepEqual(readSave(JSON.stringify(final)), final)
})

test('Грядка и печать открываются после подсвеченного препятствия, возвращаются после отмены и снимаются перемешиванием', () => {
  for (const [level, mark] of [
    [181, 'soil'],
    [196, 'seal'],
  ]) {
    const run = start(level)
    const cells = layoutForRun(run)
    let done = false
    for (const id of deal(run, cells)) {
      const covered = cells.findIndex(
        (_, i) => blocked(run, cells, i) === mark && blockers(run, cells, i, mark).join() === '' + id
      )
      assert.ok(pick(run, cells, id))
      if (covered >= 0) {
        assert.equal(blocked(run, cells, covered), '')
        assert.ok(assist(run, cells, 'undo'))
        assert.equal(blocked(run, cells, covered), mark)
        assert.deepEqual(blockers(run, cells, covered, mark), [id])
        const s = { ...fresh(), stars: Array(level - 1).fill(3), run }
        assert.deepEqual(readSave(JSON.stringify(s)), s)
        assert.ok(assist(run, cells, 'shuffle'))
        assert.equal(blocked(run, cells, covered), '')
        for (const next of deal(run, cells)) assert.ok(pick(run, cells, next))
        assert.ok(complete(s))
        done = true
        break
      }
    }
    assert.ok(done)
  }
})

test('Геометрия, правила, награды и промежуточные сохранения первой кампании и 365 заданий не меняются', () => {
  const hash = createHash('sha256')
  const levels = Array.from({ length: LEGACY_LEVELS }, (_, i) => i + 1)
  for (let day = 1; day <= 365; day++)
    levels.push(Number(new Date(Date.UTC(2027, 0, day)).toISOString().slice(0, 10).replaceAll('-', '')))
  const add = (value) => hash.update(JSON.stringify(value) + '\n')
  for (const level of levels) {
    const s = { ...fresh(), stars: Array(Math.min(level - 1, LEGACY_LEVELS)).fill(3), run: start(level) }
    // Сравниваем с историческим форматом, где музыка была выключена и мест в профиле ещё не было.
    s.music = false
    delete s.traySlots
    const cells = layoutForRun(s.run)
    add([level, cells, s.run, season(level), traits(level)])
    for (const i of deal(s.run, cells)) {
      add(pick(s.run, cells, i))
      const serialized = JSON.stringify(s)
      assert.ok(readSave(serialized))
      add(serialized)
    }
    add(complete(s))
    add(s)
  }
  // Вычислено на нетронутом 9f4562d1; проверяем не только стартовый снимок.
  assert.equal(hash.digest('hex'), '2ea4c8184415a23af5cc6023971cd1ef03490d785687cb62dc7ee5de550f75f6')
})

test('После ускорения раздачи сохраняются пути и перемешивания всех карт и 365 дат', () => {
  // Эталон 2208147f: проверяем, что сохраняются именно индексы открытых
  // плиток и последовательность выбора, а не только возможность победить.
  const hash = createHash('sha256')
  const levels = Array.from({ length: 500 }, (_, i) => i + 1)
  for (let day = 1; day <= 365; day++)
    levels.push(Number(new Date(Date.UTC(2027, 0, day)).toISOString().slice(0, 10).replaceAll('-', '')))
  for (const n of levels) {
    const run = start(n)
    const cells = layout(n)
    const path = deal(run, cells)
    hash.update(JSON.stringify([run, cells, path]))
    for (const id of path.slice(0, 7)) assert.ok(pick(run, cells, id))
    hash.update(JSON.stringify(run))
    assert.ok(assist(run, cells, 'shuffle'))
    hash.update(JSON.stringify(run))
  }
  assert.equal(hash.digest('hex'), '6c72a5a37e5713a6e4a9ed90adaacb6306f96b040a48823adbd3d66f657b2358')
})
