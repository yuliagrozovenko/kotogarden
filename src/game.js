import { beds, campaignProfile, expansion, plant } from './campaign.js'

export const fruitNames = [
  'Клубника',
  'Виноград',
  'Лимон',
  'Вишня',
  'Морковь',
  'Яблоко',
  'Черника',
  'Арбуз',
  'Тыква',
  'Груша',
  'Грибы',
  'Кукуруза',
]
export const gardens = [
  'Яблочный дворик',
  'Ягодная опушка',
  'Дачные грядки',
  'Лимонная роща',
  'Виноградный склон',
  'Арбузная поляна',
  'Тыквенный луг',
  'Лесная тропка',
  'Снежная вишня',
  'Грушевый цвет',
  'Кукурузный луг',
  'Черничная поляна',
  ...expansion.map(([name]) => name),
]
export const stickers = [5, 0, 4, 2, 1, 7, 8, 10, 3, 9, 11, 6, ...expansion.map((entry) => entry[3])]
export const CHAPTER = 15
export const LEGACY_LEVELS = 180
export const LEVELS = 500
export const chapter = (level) => Math.floor((level - 1) / CHAPTER)
export const isExpansion = (level) => level > LEGACY_LEVELS && level <= LEVELS
export const chapterFirst = (page) => page * CHAPTER + 1
export const chapterLast = (page) => Math.min((page + 1) * CHAPTER, LEVELS)

// Букет главы не связан с дополнительными цветками на плитках. Полная
// последняя глава короче остальных; старым профилям пересчёт не нужен.
export const chapterBouquets = (save) =>
  save.stars.length === LEVELS ? gardens.length : chapter(save.stars.length + 1)
export const decorations = { l: 'Фонарь', f: 'Кормушка', b: 'Скамейка' }
export function canPlace(save, id) {
  const placed = save.glade ?? ''
  return (
    typeof id === 'string' &&
    Object.hasOwn(decorations, id) &&
    !placed.includes(id) &&
    placed.length < chapterBouquets(save)
  )
}

// Другой стиль — только внешний вид уже установленного предмета, а не новый предмет или награда.
const decorationIds = Object.keys(decorations)
export const alternateLook = (save, id) => !!(save.glade?.includes(id) && save.gladeLooks?.includes(id))
export function withLook(save, id, alt) {
  if (
    typeof id !== 'string' ||
    !Object.hasOwn(decorations, id) ||
    !save.glade?.includes(id) ||
    typeof alt !== 'boolean' ||
    alternateLook(save, id) === alt
  )
    return undefined
  return decorationIds.filter((key) => (key === id ? alt : alternateLook(save, key))).join('')
}
export const season = (level) =>
  level > LEVELS
    ? level % 4
    : isExpansion(level)
      ? expansion[chapter(level) - 12][4]
      : Math.floor(chapter(level) / 3)
export const seasons = ['Лето', 'Осень', 'Зима', 'Весна']
export function traits(level) {
  if (isExpansion(level)) {
    const p = campaignProfile(level)
    return { ...p, boss: p.finale }
  }
  const boss = level % CHAPTER === 0
  return {
    bloom: level >= 4 && (boss || level % 3 !== 0),
    leaves: level >= 6 && (boss || [0, 1].includes(level % 6)),
    ice: level >= 9 && (boss || [1, 4].includes(level % 5)),
    gate: level >= 16 && (boss || [0, 2].includes(level % 4)),
    order: level > 2 && level <= LEVELS && (boss || level % 3 === 0),
    boss,
  }
}
export const costs = { undo: 25, shuffle: 35, magic: 50 }
export const slotCount = 7
export const slotMilestones = [3, 8]
const slotPrices = [75, 140]
export function gardenSlots(save) {
  const earned = 5 + slotMilestones.filter((n) => save.stars.length >= n).length
  return Math.max(earned, [6, 7].includes(save.traySlots) ? save.traySlots : 5)
}
export function trayCapacity(save, golden = false) {
  if (golden) return slotCount + 1
  if (save.run.level > LEVELS || save.run.legacyTray === true) return slotCount
  return gardenSlots(save)
}
export function nextSlot(save, golden = false) {
  const count = trayCapacity(save, golden)
  if (count >= slotCount) return null
  return { number: count + 1, after: slotMilestones[count - 5], cost: slotPrices[count - 5] }
}
export function buySlot(save, number, golden = false) {
  const offer = nextSlot(save, golden)
  if (!offer || offer.number !== number || save.coins < offer.cost) return false
  save.coins -= offer.cost
  save.traySlots = number
  return true
}

export function timeLimit(run) {
  if (run.level < 11 || run.level > LEVELS) return 0
  const [base, perTile] = run.level <= 20 ? [45, 2.5] : run.level <= 50 ? [35, 2.25] : [30, 2]
  return Math.ceil((base + perTile * run.board.length + (traits(run.level).boss ? 15 : 0)) / 5) * 5000
}
export function formatTime(ms) {
  const seconds = Math.ceil(ms / 1000)
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
}
// Начатую до обновления раскладку можно доиграть с прежней вместимостью.
export function prepareGarden(save) {
  for (const run of [save.run, save.savedCampaign]) {
    if (!run) continue
    const slots = gardenSlots(save)
    if (
      save.traySlots === undefined &&
      slots < slotCount &&
      (run.board.includes(-1) || run.mixes > 0 || run.assists > 0)
    )
      run.legacyTray = true
    const limit = timeLimit(run)
    if (!limit || !Number.isSafeInteger(run.timeLeft) || run.timeLeft < 0 || run.timeLeft > limit)
      delete run.timeLeft
  }
  if (![5, 6, 7].includes(save.traySlots)) save.traySlots = 5
}

export function today(date = new Date()) {
  return date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate()
}

function rng(seed) {
  let n = seed >>> 0
  return () => {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0
    return n / 4294967296
  }
}

function shuffled(values, rand) {
  const copy = [...values]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

// Сдвиг между этажами равен половине плитки: верхняя плитка может закрывать несколько нижних.
const base = [5, 7, 7, 7, 5]
const shapes = [
  [base, [4, 4]],
  [
    [3, 5, 7, 5, 3],
    [4, 6, 6, 4],
    [3, 3, 3],
  ],
  [base, [4, 6, 6, 4], [3, 5, 3]],
  [
    [7, 5, 3, 5, 7],
    [4, 2, 2, 4],
    [3, 1, 3],
  ],
  [
    [5, 7, 5, 7, 5],
    [6, 4, 4, 6],
    [3, 3, 3],
  ],
  [
    [7, 7, 7, 7, 7],
    [6, 6, 6, 6],
    [5, 3, 5],
  ],
  [
    [3, 7, 7, 7, 3],
    [4, 6, 6, 4],
    [3, 5, 3],
  ],
  [
    [5, 7, 7, 7, 5],
    [6, 6, 6, 6],
    [5, 5, 5],
  ],
  [
    [7, 5, 7, 5, 7],
    [4, 4, 4, 4],
    [1, 3, 1],
  ],
  [
    [7, 7, 5, 7, 7],
    [6, 4, 4, 6],
    [3, 3, 3],
  ],
  [
    [7, 7, 5, 3, 1],
    [6, 4, 2, 2],
    [5, 3, 1],
  ],
  [
    [1, 3, 7, 5, 3],
    [2, 4, 6, 4],
    [1, 3, 3],
  ],
  [
    [5, 7, 3, 7, 5],
    [6, 4, 4, 6],
    [5, 1, 5],
  ],
  [
    [5, 3, 7, 3, 5],
    [4, 6, 6, 4],
    [3, 5, 3],
  ],
  [
    [3, 5, 7, 7, 7],
    [4, 6, 6, 6],
    [3, 5, 5],
  ],
  [
    [7, 7, 7, 5, 3],
    [6, 6, 4, 4],
    [5, 5, 3],
  ],
]
// В 1.0 не было цветов. Посреди старой партии нельзя запирать доступные
// плитки, выдавать новый букет или отвергать сохранённый из-за него ход.
export function layoutForRun(run) {
  return layout(run.level, run.bouquet !== undefined)
}

function link(cells) {
  // Для кратности трём снимаем только верхние плитки: иначе получится висящий в воздухе этаж.
  while (cells.length % 3) cells.pop()
  cells.forEach((cell) => {
    cell.above = []
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i]
      if (c.z > cell.z && Math.abs(c.x - cell.x) < 1 && Math.abs(c.y - cell.y) < 1) cell.above.push(i)
    }
  })
}

export function layout(level, flowers = true) {
  if (isExpansion(level)) {
    const profile = campaignProfile(level)
    const cells = beds(level, rng(Math.imul(level, 19661)), profile)
    link(cells)
    const path = route(
      cells.map(() => 0),
      cells,
      dealRandom(level, 0)
    )
    plant(cells, path, profile, flowers)
    return cells
  }
  const difficulty = level > LEVELS ? 27 : level
  const pattern = level === 1 ? 0 : 1 + ((level * 7 + chapter(level) * 4) % (shapes.length - 1))
  const rows = shapes[pattern].slice(0, difficulty < 5 ? 2 : 3)
  const random = rng(Math.imul(level, 19589))
  if (difficulty >= 15 && level % 5 !== 2)
    rows.push(
      [
        [2, 2],
        [4, 2],
        [2, 4],
        [4, 4],
      ][level % 4]
    )
  if (difficulty >= 30 && level % 5 === 0) rows.push([[3], [1], [1, 3, 1]][chapter(level) % 3])
  const cells = []
  rows.forEach((layer, z) =>
    layer.forEach((width, row) => {
      const gap = difficulty >= 5 && z > 0 && width >= 3 && random() < 0.32
      for (let col = 0; col < width; col++) {
        const x = col - (width - 1) / 2
        const y = row - (layer.length - 1) / 2
        if (gap && Math.abs(x) < 1) continue
        if (z && !cells.some((c) => c.z === z - 1 && Math.abs(x - c.x) < 1 && Math.abs(y - c.y) < 1)) continue
        cells.push({ x, y, z })
      }
    })
  )
  link(cells)
  const { ice, gate, bloom } = traits(level)
  if (ice || gate || bloom) {
    // Преграду ставим после ключа в заведомо проходимом порядке. Для льда выбираем нижние
    // плитки достаточно далеко от старта, чтобы игрок успел собрать нужные тройки.
    const path = route(
      cells.map(() => 0),
      cells,
      dealRandom(level, 0)
    )
    if (bloom && flowers) {
      // На гарантированном пути каждый бутон должен быть доступен до связанной с ним лозы.
      const count = difficulty < 30 ? 2 : difficulty < 90 ? 3 : 4
      for (let j = 0; j < count; j++) cells[path[1 + j * 2]].bud = true
      const buds = path.filter((i) => cells[i].bud)
      if (difficulty >= 12)
        for (const id of path.slice(10, 10 + count)) {
          if (!cells[id].frost) cells[id].vines = buds
        }
    }
    if (gate) {
      const key = path[0]
      cells[key].key = true
      for (const id of path.slice(1, 5)) cells[id].requires = key
    }
    if (ice) {
      const steps = difficulty >= 45 ? 4 : 2
      const eligible = path.slice(steps === 4 ? 18 : 9).filter((id) => cells[id].z === 0)
      eligible.sort((a, b) => cells[a].above.length - cells[b].above.length)
      for (const id of eligible.slice(0, 5)) cells[id].frost = steps
    }
  }
  return cells
}

export function blocked(r, cells, id, found = r.board.length / 3 - remaining(r)) {
  const cell = cells[id]
  if (!cell || r.board[id] < 0) return 'gone'
  if (!free(cells, r.board, id)) return 'covered'
  if (r.mixes) return ''
  if (cell.requires !== undefined && r.board[cell.requires] >= 0) return 'lock'
  if (cell.frost > found) return 'ice'
  if (cell.vines?.some((i) => r.board[i] >= 0)) return 'vine'
  if (cell.soil?.some((i) => r.board[i] >= 0)) return 'soil'
  if (cell.seal && r.board[cell.seal.key] >= 0) return 'seal'
  return ''
}

export function blockers(run, cells, id, obstruction) {
  const c = cells[id]
  const ids = obstruction === 'soil' ? c.soil : obstruction === 'seal' ? [c.seal.key] : []
  return ids.filter((i) => run.board[i] >= 0)
}

export function free(cells, board, i) {
  return board[i] >= 0 && !cells[i].above.some((n) => board[n] >= 0)
}

// Уровень и номер перемешивания определяют один и тот же путь снятия сверху вниз.
// Раздача сначала дополняет лоток, затем чередует до трёх троек: ожидать будут не более шести плодов.
const dealRandom = (level, mixes) => rng(Math.imul(level, 7919) + Math.imul(mixes, 104729))
function route(board, cells, random) {
  const work = board.slice()
  const solution = []
  // Порядок индексов определяет раздачу. Повторно используем буфер, но
  // заполняем его по возрастанию на каждом шаге, включая перемешивание.
  const open = new Array(work.length)
  for (;;) {
    let count = 0
    for (let i = 0; i < work.length; i++) if (free(cells, work, i)) open[count++] = i
    if (!count) break
    const id = open[Math.floor(random() * count)]
    solution.push(id)
    work[id] = -1
  }
  return solution
}

export function deal(run, cells) {
  const random = dealRandom(run.level, run.mixes)
  const solution = route(run.board, cells, random)
  const counts = Array(fruitNames.length).fill(0)
  for (const fruit of run.board) if (fruit >= 0) counts[fruit]++
  const order = []
  const groups = [],
    singles = []
  for (let f = 0; f < fruitNames.length; f++) {
    const amount = counts[f]
    if (amount % 3 === 1) order.push(f)
    if (amount % 3 === 2) singles.push(f, f)
    for (let i = 0; i < Math.floor(amount / 3); i++) groups.push(f)
  }
  order.push(...singles)
  const batch = isExpansion(run.level)
    ? campaignProfile(run.level).batch
    : run.level <= 2
      ? 1
      : run.level <= 10
        ? 2
        : 3
  const colors = shuffled(groups, random)
  for (let i = 0; i < colors.length; i += batch) {
    order.push(
      ...shuffled(
        colors.slice(i, i + batch).flatMap((f) => [f, f, f]),
        random
      )
    )
  }
  solution.forEach((id, i) => {
    run.board[id] = order[i]
  })
  return solution
}

export function start(level) {
  const cells = layout(level)
  const palette = [0, 1, 2, 5, 6, 4, 7, 3, 8, 9, 10, 11]
  const kinds = isExpansion(level)
    ? campaignProfile(level).kinds
    : Math.min(12, 6 + Math.floor(level / 4)) - (level > 16 && level % 5 === 2 ? 3 : 0)
  if (level > 4) {
    const favorite = stickers[chapter(level)] ?? 0
    const index = palette.indexOf(favorite)
    ;[palette[0], palette[index]] = [palette[index], palette[0]]
  }
  const board = cells.map((_, i) => palette[Math.floor(i / 3) % kinds])
  const run = { level, board, tray: [], previous: null, assists: 0, mixes: 0 }
  const solution = deal(run, cells)
  if (traits(level).bloom) run.bouquet = false
  if (traits(level).order) {
    run.target = board[solution[0]]
    run.delivered = false
  }
  return run
}

export function remaining(run) {
  return (run.board.filter((f) => f >= 0).length + run.tray.length) / 3
}

export function blooms(run, cells) {
  const planted = cells.filter((c) => c.bud).length
  const left = cells.reduce((n, c, i) => n + Number(c.bud === true && run.board[i] >= 0), 0)
  return { planted, left, limit: planted + 1 }
}

// Маршрут выводится из уже выданных наград. Не храним в сохранении ещё один
// указатель уровня: после повтора, перезагрузки и смены профиля он мог бы устареть.
export function bouquetTrail(save, page) {
  const first = chapterFirst(page)
  const last = chapterLast(page)
  const levels = Array.from({ length: last - first + 1 }, (_, i) => first + i).filter((n) => traits(n).bloom)
  const missing = levels.filter((n) => !save.flowers?.includes(n))
  const available = save.stars.length >= last && save.run.level <= LEVELS
  const next = available ? (missing.find((n) => n > save.run.level) ?? missing[0]) : undefined
  return { levels, missing, next }
}

export function pick(run, cells, id, capacity = slotCount) {
  if (!Number.isInteger(id) || blocked(run, cells, id) || run.tray.length >= capacity) return null
  const fruit = run.board[id]
  run.previous = { id, fruit, tray: [...run.tray] }
  if (run.target !== undefined) run.previous.delivered = run.delivered
  if (run.bouquet) run.previous.bouquet = true
  run.board[id] = -1
  if (cells[id].bud && !run.mixes) {
    const { left, limit } = blooms(run, cells)
    if (!left && run.board.length / 3 - remaining(run) < limit) run.bouquet = true
  }
  let slot = run.tray.lastIndexOf(fruit) + 1
  if (!slot) slot = run.tray.length
  run.tray.splice(slot, 0, fruit)
  const matched = run.tray.filter((f) => f === fruit).length === 3
  if (matched) {
    run.tray.splice(slot - 2, 3)
    deliver(run, fruit)
  }
  return { fruit, slot, matched }
}

function deliver(run, f) {
  if (f === run.target && run.board.length / 3 - remaining(run) <= 5) run.delivered = true
}

export function magicFruit(run) {
  return run.tray.find((f, i, a) => a.indexOf(f) !== i) ?? run.tray[0] ?? run.board.findLast((f) => f !== -1)
}
export function assist(run, cells, name, capacity = slotCount) {
  if (name === 'undo') {
    if (!run.previous) return false
    const { id, fruit, tray } = run.previous
    if (run.bouquet !== undefined) run.bouquet = !!run.previous.bouquet
    run.board[id] = fruit
    run.tray = tray
    if (run.target !== undefined) run.delivered = run.previous.delivered
  } else if (name === 'shuffle') {
    if (run.tray.length >= capacity) return false
    run.mixes++
    deal(run, cells)
  } else if (name === 'magic') {
    const target = magicFruit(run)
    if (target === undefined) return false
    run.tray = run.tray.filter((f) => f !== target)
    let needed = run.board.filter((f) => f === target).length % 3 || 3
    for (let i = run.board.length - 1; i >= 0 && needed; i--) {
      if (run.board[i] === target) {
        run.board[i] = -1
        needed--
      }
    }
    deliver(run, target)
  } else return false
  run.assists++
  run.previous = null
  return true
}

export function fresh() {
  return {
    v: 1,
    updated: 0,
    stars: [],
    daily: 0,
    coins: 100,
    boosters: { undo: 3, shuffle: 3, magic: 3 },
    sound: true,
    music: true,
    traySlots: 5,
    run: start(1),
    savedCampaign: null,
  }
}

export function complete(save) {
  const run = save.run
  if (remaining(run) !== 0) return null
  const stars = run.assists === 0 ? 3 : run.assists <= 2 ? 2 : 1
  const daily = run.level > LEVELS
  const previous = daily ? Number(save.daily >= run.level) * 3 : save.stars[run.level - 1] || 0
  const tip = !previous && run.delivered ? 15 : 0
  const coins = daily ? (previous ? 0 : 60) : Math.max(0, stars - previous) * 10 + tip
  let gift
  if (!previous && (daily || run.level % 5 === 0)) {
    gift = daily
      ? ['undo', 'shuffle', 'magic'][run.level % 3]
      : ['magic', 'undo', 'shuffle'][(run.level / 5) % 3]
    save.boosters[gift]++
  }
  // Цветок можно подобрать при повторном прохождении, даже если рекорд по звёздам не изменился.
  const bouquet = !!(run.bouquet && !daily && !save.flowers?.includes(run.level))
  if (bouquet) {
    ;(save.flowers ??= []).push(run.level)
    save.boosters.undo++
  }
  save.coins += coins
  if (daily) save.daily = Math.max(run.level, save.daily)
  else save.stars[run.level - 1] = Math.max(stars, previous)
  return { coins, stars, gift, tip, bouquet }
}

const natural = (n) => Number.isSafeInteger(n) && n >= 0
const isFruit = (n) => natural(n) && n < fruitNames.length
function validRun(r, unlocked) {
  if (
    !r ||
    !natural(r.level) ||
    !r.level ||
    (r.level > unlocked && (r.level < 20260101 || r.level > 99991231)) ||
    !natural(r.assists) ||
    !natural(r.mixes) ||
    !Array.isArray(r.board) ||
    !r.board.every((f) => f === -1 || isFruit(f)) ||
    !Array.isArray(r.tray) ||
    r.tray.length > 8 ||
    !r.tray.every(isFruit)
  )
    return false
  if (isExpansion(r.level) && traits(r.level).bloom && typeof r.bouquet !== 'boolean') return false
  const cells = layoutForRun(r)
  if (r.board.length !== cells.length) return false
  if (
    r.bouquet !== undefined &&
    (typeof r.bouquet !== 'boolean' || !traits(r.level).bloom || (r.bouquet && blooms(r, cells).left))
  )
    return false
  if (traits(r.level).order && (!isFruit(r.target) || typeof r.delivered !== 'boolean')) return false
  if (!traits(r.level).order && (r.target !== undefined || r.delivered !== undefined)) return false
  const valid = fruitNames.every((_, f) => {
    const count = r.tray.filter((x) => x === f).length
    return count < 3 && (count + r.board.filter((x) => x === f).length) % 3 === 0
  })
  if (!valid) return false
  if (r.previous) {
    const { id, fruit, tray } = r.previous
    if (
      !natural(id) ||
      r.board[id] !== -1 ||
      !isFruit(fruit) ||
      !Array.isArray(tray) ||
      tray.length > 7 ||
      !tray.every(isFruit)
    )
      return false
    const before = { ...r, tray: [...tray], board: [...r.board] }
    if (r.target !== undefined) {
      if (typeof r.previous.delivered !== 'boolean') return false
      before.delivered = r.previous.delivered
    }
    if (r.previous.bouquet !== undefined && (r.previous.bouquet !== true || !r.bouquet || cells[id].bud))
      return false
    if (r.bouquet !== undefined) before.bouquet = !!r.previous.bouquet
    before.board[id] = fruit
    if (
      !pick(before, cells, id, 8) ||
      before.tray.join() !== r.tray.join() ||
      before.bouquet !== r.bouquet ||
      before.delivered !== r.delivered
    )
      return false
  }
  return true
}

export function readSave(raw) {
  try {
    const s = typeof raw === 'string' ? JSON.parse(raw) : raw
    if (
      s?.v !== 1 ||
      !Array.isArray(s.stars) ||
      s.stars.length > LEVELS ||
      !s.stars.every((n) => [1, 2, 3].includes(n)) ||
      !natural(s.updated) ||
      (s.flowers !== undefined &&
        (!Array.isArray(s.flowers) ||
          s.flowers.length > LEVELS ||
          !s.flowers.every((n) => Number.isInteger(n) && n > 0 && n <= LEVELS))) ||
      !natural(s.coins) ||
      !natural(s.daily) ||
      !Object.keys(costs).every((k) => natural(s.boosters?.[k])) ||
      typeof s.sound !== 'boolean' ||
      typeof s.music !== 'boolean'
    )
      return null
    const unlocked = Math.min(LEVELS, s.stars.length + 1)
    if (s.theme != null && (!natural(s.theme) || s.theme > Math.min(3, Math.floor(s.stars.length / 45))))
      return null
    if (
      !validRun(s.run, unlocked) ||
      (s.savedCampaign && (!validRun(s.savedCampaign, unlocked) || s.savedCampaign.level > LEVELS))
    )
      return null
    let profile = s
    // Устаревший или повреждённый декор не должен испортить всю партию.
    // Сохраняем только узнаваемые предметы в порядке их выбора.
    if (s.glade !== undefined) {
      let glade = ''
      if (typeof s.glade === 'string' && s.glade.length <= Object.keys(decorations).length)
        for (const id of s.glade) if (canPlace({ stars: s.stars, glade }, id)) glade += id
      if (glade !== s.glade) profile = { ...s, glade }
    }
    if (profile.gladeLooks !== undefined) {
      const looks =
        typeof profile.gladeLooks === 'string' && profile.gladeLooks.length <= decorationIds.length
          ? decorationIds.filter((id) => alternateLook(profile, id)).join('')
          : ''
      if (looks !== profile.gladeLooks) {
        profile = { ...profile }
        if (looks) profile.gladeLooks = looks
        else delete profile.gladeLooks
      }
    }
    return profile
  } catch {
    return null
  }
}
