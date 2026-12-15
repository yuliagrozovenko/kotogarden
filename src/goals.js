import { blocked, blooms, LEVELS, remaining, traits } from './game.js'

export const terrainGuide = {
  layers: ['Слои', 'Снимите все плитки над той, которую хотите взять.'],
  leaves: ['Листва', 'Плод станет виден, когда над ним не останется плиток.'],
  vines: ['Лоза', 'Снимите плитки с цветками, к которым тянется лоза.'],
  frost: ['Лёд', 'Собирайте тройки в лотке. Разный лёд тает на разном счёте.'],
  lock: ['Замки', 'Снимите плитку с золотым ключом, чтобы открыть замки.'],
  soil: ['Грядки', 'Нажмите грядку: подсветятся соседи, которых нужно снять.'],
  seal: ['Печати', 'Найдите плитку с каплей того же номера.'],
}

export function levelPlan(run, cells, save) {
  const total = run.board.length / 3
  const made = total - remaining(run)
  const daily = run.level > LEVELS
  const { planted, left, limit } = blooms(run, cells)
  const stillHere = (id) => run.board[id] >= 0
  const terrain = { layers: 0, leaves: 0, vines: 0, frost: 0, lock: 0, soil: 0, seal: 0 }
  const cover = traits(run.level).leaves ? 'leaves' : 'layers'
  cells.forEach((c, i) => {
    if (!stillHere(i)) return
    if (c.above.some(stillHere)) terrain[cover]++
    if (run.mixes) return
    if (c.vines?.some(stillHere)) terrain.vines++
    if (c.frost > made) terrain.frost++
    if (c.requires !== undefined && stillHere(c.requires)) terrain.lock++
    if (c.soil?.some(stillHere)) terrain.soil++
    if (c.seal && stillHere(c.seal.key)) terrain.seal++
  })
  let order = null
  if (run.target !== undefined) {
    order = {
      fruit: run.target,
      state: save.stars[run.level - 1] ? 'repeat' : run.delivered ? 'ready' : made < 5 ? 'active' : 'late',
    }
  }
  let bouquet = null
  if (!daily && planted) {
    bouquet = {
      gathered: planted - left,
      planted,
      limit,
      state: save.flowers?.includes(run.level)
        ? 'owned'
        : run.bouquet
          ? 'ready'
          : !left || made >= limit || run.mixes
            ? 'late'
            : 'active',
    }
  }
  return {
    made,
    total,
    daily,
    dailyReward: daily && save.daily < run.level,
    order,
    bouquet,
    terrain: Object.entries(terrain).flatMap(([kind, count]) => (count ? [{ kind, count }] : [])),
  }
}

// Подсказка не раскрывает закрытые плитки и не делает ходы. Все отмеченные
// плитки уже доступны; даже если последняя заполнит лоток, тройка освободит место.
export function openTriple(run, cells, capacity, wanted) {
  const spaces = capacity - run.tray.length
  if (spaces <= 0) return null
  const open = new Map()
  const made = run.board.length / 3 - remaining(run)
  for (const [id, fruit] of run.board.entries()) {
    if (fruit < 0 || blocked(run, cells, id, made)) continue
    if (!open.has(fruit)) open.set(fruit, [])
    open.get(fruit).push(id)
  }
  const matches = []
  for (const [fruit, ids] of open) {
    const held = run.tray.filter((f) => f === fruit).length
    const needed = 3 - held
    if (needed > 0 && needed <= spaces && ids.length >= needed)
      matches.push({ fruit, ids: ids.slice(0, needed), held })
  }
  matches.sort(
    (a, b) =>
      b.held - a.held || Number(b.fruit === wanted) - Number(a.fruit === wanted) || a.ids[0] - b.ids[0]
  )
  return matches[0] ?? null
}
