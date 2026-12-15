// Новые сады добавляются только после первой кампании. Порядок, фигуры и
// семена глав уже участвуют в сохранении партии: редактировать их задним
// числом нельзя без отдельной миграции.
export const expansion = [
  // Название, силуэт, основная преграда, плод главы, сезон.
  ['Клеверные грядки', 'clover', 'soil', 0, 3],
  ['Теплица трёх капель', 'hourglass', 'seal', 9, 3],
  ['Вересковый мост', 'bridge', 'vines', 6, 0],
  ['Медовые террасы', 'stairs', 'soil', 5, 0],
  ['Сад стрекоз', 'wings', 'seal', 3, 0],
  ['Имбирная аллея', 'avenue', 'leaves', 4, 1],
  ['Фонтан подо льдом', 'fountain', 'ice', 7, 2],
  ['Пруд фонариков', 'pond', 'seal', 2, 1],
  ['Сосновые ступени', 'slope', 'mixed', 10, 2],
  ['Снежная оранжерея', 'star', 'ice', 11, 2],
  ['Жёлтые арки', 'gates', 'soil', 2, 3],
  ['Остров пионов', 'clover', 'vines', 1, 3],
  ['Кленовый лабиринт', 'maze', 'leaves', 8, 1],
  ['Туманные беседки', 'bridge', 'seal', 9, 1],
  ['Ночные грядки', 'avenue', 'mixed', 6, 0],
  ['Грибные холмы', 'slope', 'soil', 10, 1],
  ['Каскад трёх ручьёв', 'fountain', 'seal', 5, 3],
  ['Ветер с полей', 'wings', 'vines', 11, 0],
  ['Ледяной венок', 'pond', 'ice', 7, 2],
  ['Звёзды над бахчой', 'star', 'mixed', 8, 0],
  ['Лабиринт светлячков', 'maze', 'mixed', 3, 1],
  ['Дерево четырёх ветров', 'gates', 'mixed', 1, 3],
]

export const featureNames = {
  soil: 'Грядки',
  seal: 'Печати',
  vines: 'Переплетённые лозы',
  ice: 'Ступени льда',
  leaves: 'Листва',
  mixed: 'Смешанные преграды',
}

// Силуэты основания и две формы для террас, а не случайная прямоугольная сетка.
// Точки обозначают пустые клетки. Все координаты имеют шаг в половину плитки.
const shapes = {
  clover: ['.##.##.', '#######', '.#####.', '#######', '.##.##.'],
  hourglass: ['#######', '.#####.', '..###..', '.#####.', '#######'],
  bridge: ['###.###', '###.###', '#######', '#######', '..###..'],
  stairs: ['####...', '######.', '#######', '.######', '...####'],
  wings: ['#.....#', '###.###', '#######', '.#####.', '..###..'],
  avenue: ['###.###', '.#####.', '#######', '.#####.', '###.###'],
  fountain: ['...#...', '.#####.', '#######', '#######', '.#####.'],
  pond: ['.#####.', '###.###', '##...##', '###.###', '.#####.'],
  slope: ['..#####', '.######', '#######', '#####..', '####...'],
  star: ['...#...', '..###..', '#######', '.#####.', '.##.##.'],
  gates: ['###.###', '#######', '.#####.', '#######', '###.###'],
  maze: ['#######', '#.#.#.#', '#######', '###.###', '#######'],
}

const terraces = [
  [4, 4, 4],
  [3, 5, 5],
  [6, 4, 6],
  [2, 6, 6, 2],
  [5, 3, 5, 3],
  [4, 6, 6, 4],
  [5, 7, 5],
  [6, 2, 4, 6],
]
const crowns = [
  [3, 3],
  [2, 4, 2],
  [3, 5, 3],
  [4, 2, 4],
  [2, 5, 2],
  [3, 5, 5],
  [4, 4, 4],
]

export function campaignProfile(level) {
  const offset = level - 181
  const page = Math.floor(offset / 15)
  const step = offset % 15
  const [, shape, feature, , theme] = expansion[page]
  const finale = step === 14 || level === 500
  const opener = step === 0
  // Первый уровень главы показывает её основную преграду в более мелкой
  // раскладке. Финал сводит знакомые преграды; затем сложность снова отступает.
  return {
    page,
    step,
    shape,
    feature,
    theme,
    opener,
    finale,
    soil: feature === 'soil' || (feature === 'mixed' && step % 4 !== 1) || (page >= 4 && finale),
    seal: feature === 'seal' || (feature === 'mixed' && !opener) || (page >= 5 && finale),
    ice: feature === 'ice' || (page >= 6 && (finale || (feature === 'mixed' && step % 4 === 3))),
    leaves: feature === 'leaves' || (page >= 8 && step % 4 === 2) || level === 500,
    bloom: feature === 'vines' || finale || (!opener && step % 3 === 1),
    order: finale || (!opener && step % 5 === 3),
    batch: opener && page < 6 ? 1 : page < 6 || (step % 5 === 0 && !finale) ? 2 : 3,
    kinds: Math.min(12, 8 + Math.floor(page / 5)) - (opener ? 1 : 0),
  }
}

export function beds(level, random, profile = campaignProfile(level)) {
  const { page, step, shape, opener, finale } = profile
  const cells = []
  const mirror = (page + step) % 2 ? -1 : 1
  const shifted = (step % 3) - 1
  const rows = shapes[shape]
  const add = (x, y, z) => {
    if (Math.abs(x) > 3 || Math.abs(y) > 2) return
    if (z && !cells.some((c) => c.z === z - 1 && Math.abs(x - c.x) < 1 && Math.abs(y - c.y) < 1)) return
    cells.push({ x: x === 0 ? 0 : x, y: y === 0 ? 0 : y, z })
  }

  for (let j = 0; j < rows.length; j++)
    for (let i = 0; i < 7; i++) {
      const centre = Math.abs(i - 3) < 2 && Math.abs(j - 2) < 2
      const edge = i === 0 || i === 6 || j === 0 || j === 4
      const mark = rows[j][i] === '#'
      const keep = centre || !edge || finale || random() > (opener ? 0.18 : 0.08)
      const terrace = !mark && !centre && page >= 6 && random() < 0.24
      if ((mark && keep) || terrace) add((i - 3) * mirror, j - 2, 0)
    }

  function floor(widths, z, dx, dy, window) {
    widths.forEach((width, row) => {
      for (let i = 0; i < width; i++) {
        const x = i - (width - 1) / 2
        if (window && row % 2 === 1 && Math.abs(x) < 1) continue
        add(x + dx, row - (widths.length - 1) / 2 + dy, z)
      }
    })
  }
  const terrace = opener
    ? [4, 4, 4]
    : finale
      ? [6, 4, 6, 4]
      : terraces[(page * 3 + step * 5) % terraces.length]
  floor(terrace, 1, shifted * 0.5 * mirror, step % 2 ? 0.5 : -0.5, step % 5 === 2)
  const crown = opener ? [2, 3, 2] : finale ? [4, 6, 4] : crowns[(page * 5 + step * 3) % crowns.length]
  floor(crown, 2, Math.floor(random() * 3) - 1, step % 2 ? 0 : 0.5, step % 4 === 1)
  if (finale || (!opener && page >= 3 && step % 5 >= 2)) {
    floor((page + step) % 3 === 0 ? [4, 4] : [2, 4, 2], 3, shifted * 0.5, -0.5, false)
  }
  if (page >= 10 && (finale || step % 5 === 4)) floor(page < 15 ? [3] : [2, 4], 4, 0, 0.5, false)
  if (level === 500) floor([1, 3, 1], 5, 0, 0, false)
  return cells
}

// Цели кладутся на конструктивный маршрут. Ни одна преграда не требует плитку,
// расположенную после неё, а ступени льда начинаются после гарантированных троек.
export function plant(cells, path, profile, flowers) {
  const { page, step, feature, soil, seal, ice, bloom, opener, finale } = profile
  const index = new Map(path.map((id, i) => [id, i]))
  const clearAt = (c) => Math.max(-1, ...c.above.map((id) => index.get(id)))
  const empty = (c) => !c.bud && !c.vines && !c.soil && !c.seal && !c.sealKey && !c.frost
  if (soil) {
    let count = opener ? 3 : finale ? 8 : 3 + (step % 3)
    for (let i = 2; i < path.length && count; i++) {
      const id = path[i]
      const c = cells[id]
      const neighbors = path.slice(0, i).filter((other) => {
        const n = cells[other]
        return n.z === c.z && Math.abs(n.x - c.x) + Math.abs(n.y - c.y) === 1
      })
      const last = neighbors.at(-1)
      if (last === undefined || index.get(last) <= clearAt(c)) continue
      c.soil = neighbors.slice(-(!opener && page >= 3 ? 2 : 1))
      count--
    }
  }
  if (seal) {
    const groups = opener ? 1 : finale || page >= 12 ? 3 : 2
    for (let number = 1; number <= groups; number++) {
      const first = number === 1 ? 2 : (number - 1) * 7
      for (let i = first; i < first + 6; i++) {
        const key = path[i]
        if (!empty(cells[key])) continue
        const locks = path.slice(i + 1).filter((id) => empty(cells[id]) && clearAt(cells[id]) < i)
        if (!locks.length) continue
        cells[key].sealKey = number
        for (const id of locks.slice(0, opener ? 3 : 2)) cells[id].seal = { key, number }
        break
      }
    }
  }
  if (bloom && flowers) {
    const count = finale ? 5 : page < 5 ? 3 : 4
    const buds = []
    // В ранней части пути всегда можно найти достаточно целей: грядки и
    // печати на самих цветках не мешают их сбору по маршруту.
    for (let i = 0; i < count; i++) {
      const id = path[1 + i * 2]
      cells[id].bud = true
      buds.push(id)
    }
    const woven = feature === 'vines' || finale
    const vines = path.slice(count * 2).filter((id) => empty(cells[id]))
    for (let k = 0; k < Math.min(vines.length, woven ? count + 2 : count); k++) {
      cells[vines[k]].vines = woven ? [buds[k % count], buds[(k + 1) % count]] : buds
    }
  }
  if (ice) {
    const last = opener ? 2 : finale ? 5 : 3 + (step % 2)
    for (const steps of [Math.min(2, last), last]) {
      // При лотке не более шести непарных плодов после 3*s+6 ходов
      // сделано не меньше s троек. Оставляем запас даже на другой размер партии.
      const frost = path.filter((id, i) => i >= steps * 3 + 6 && empty(cells[id]) && clearAt(cells[id]) < i)
      for (const id of frost.slice(0, steps === last ? 5 : 3)) cells[id].frost = steps
      if (steps === last) break
    }
  }
}
