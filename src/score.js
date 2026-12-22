import { stickers } from './game.js'
import { songFor } from './songs.js'

const major = [0, 2, 4, 5, 7, 9, 11]
const dorian = [0, 2, 3, 5, 7, 9, 10]
const minor = [0, 2, 3, 5, 7, 8, 10]
const BAR_COUNT = 8

// Аккомпанемент записан по восьмым: [вступление, ступень аккорда,
// длина в восьмых]. Вальс и качание 6/8 звучат по-разному при тех же шести восьмых.
const palettes = {
  orchard: {
    key: 62,
    scale: major,
    meter: 8,
    eighth: 0.25,
    melody: 'sine',
    chords: [0, 3, 5, 4, 1, 3, 4, 0],
    harp: [
      [1, 2, 1.3],
      [3, 4, 1.25],
      [6, 9, 1.6],
    ],
    bass: [0, 4],
    rise: 1,
    touch: 0.13,
  },
  dew: {
    key: 60,
    scale: major,
    meter: 6,
    eighth: 0.26,
    melody: 'triangle',
    chords: [0, 5, 3, 4, 1, 3, 4, 0],
    harp: [
      [1, 4, 1.7],
      [3, 2, 2.4],
      [4, 9, 1.7],
    ],
    bass: [0, 3],
    rise: 2,
    touch: 0.11,
  },
  path: {
    key: 64,
    scale: dorian,
    meter: 8,
    eighth: 0.27,
    melody: 'triangle',
    chords: [0, 3, 1, 4, 5, 3, 4, 0],
    harp: [
      [1, 4, 2.1],
      [3, 2, 2.3],
      [6, 4, 1.7],
    ],
    bass: [0, 5],
    rise: -2,
    touch: 0.11,
  },
  lantern: {
    key: 60,
    scale: minor,
    meter: 6,
    eighth: 0.285,
    melody: 'sine',
    chords: [0, 2, 3, 4, 5, 1, 4, 0],
    harp: [
      [2, 2, 1.8],
      [4, 4, 1.8],
    ],
    bass: [0],
    rise: 3,
    touch: 0.135,
  },
  snow: {
    key: 65,
    scale: major,
    meter: 6,
    eighth: 0.3,
    melody: 'sine',
    chords: [0, 1, 5, 3, 2, 3, 4, 0],
    harp: [
      [2, 4, 2.6],
      [4, 9, 1.7],
    ],
    bass: [0],
    rise: -1,
    touch: 0.125,
  },
  stream: {
    key: 62,
    scale: dorian,
    meter: 6,
    eighth: 0.24,
    melody: 'sine',
    chords: [0, 4, 3, 0, 1, 5, 4, 0],
    harp: [
      [1, 2, 1.6],
      [2, 4, 1.4],
      [4, 9, 1.8],
      [5, 4, 0.85],
    ],
    bass: [0, 3],
    rise: 2,
    touch: 0.12,
  },
  horizon: {
    key: 60,
    scale: major,
    meter: 8,
    eighth: 0.265,
    melody: 'triangle',
    chords: [0, 4, 1, 5, 3, 5, 4, 0],
    harp: [
      [0, 4, 3.2],
      [3, 2, 2.5],
      [6, 9, 1.75],
    ],
    bass: [0, 4],
    rise: 4,
    touch: 0.12,
  },
  daily: {
    key: 64,
    scale: major,
    meter: 6,
    eighth: 0.255,
    melody: 'triangle',
    chords: [0, 2, 5, 4, 1, 3, 4, 0],
    harp: [
      [1, 2, 1.7],
      [3, 4, 2.5],
      [5, 9, 0.85],
    ],
    bass: [0, 3],
    rise: 1,
    touch: 0.11,
  },
}

// Тембры глав следуют местам, а не строгой смене гаммы по номеру.
const familyByChapter = [
  'orchard',
  'dew',
  'path',
  'orchard',
  'lantern',
  'stream',
  'horizon',
  'path',
  'snow',
  'dew',
  'horizon',
  'lantern',
  'dew',
  'stream',
  'path',
  'orchard',
  'stream',
  'horizon',
  'snow',
  'lantern',
  'path',
  'snow',
  'orchard',
  'dew',
  'path',
  'lantern',
  'lantern',
  'path',
  'stream',
  'horizon',
  'snow',
  'horizon',
  'lantern',
  'horizon',
]

const rhythms = {
  8: [
    [0, 2, 5, 6],
    [0, 3, 4, 7],
    [0, 2, 4, 6],
    [0, 1, 3, 6],
    [0, 4, 5, 7],
    [0, 3, 6],
    [0, 1, 4, 6, 7],
    [0, 2, 5, 7],
  ],
  6: [
    [0, 2, 3, 5],
    [0, 1, 3, 4],
    [0, 2, 4],
    [0, 1, 3, 5],
    [0, 3, 4],
    [0, 1, 2, 4, 5],
    [0, 2, 3, 4],
    [0, 3, 5],
  ],
}

// Контуры в ступенях: подхват, дуга, качание, взлёт и ответ. Они
// переносятся по аккорду, но форма фразы и выбор контура меняются.
const motifs = [
  [0, 1, 2, 4, 2],
  [0, 2, 1, -1, 0],
  [0, -2, -1, 1, 0],
  [0, 3, 2, 1, -1],
  [0, 2, 3, 1, 2],
  [0, -1, -2, -1, 1],
  [0, 1, 3, 2, 4],
  [0, -2, 0, 2, 1],
  [0, 3, 1, 4, 2],
  [0, 1, -1, 0, -2],
  [0, 2, -1, 1, 0],
  [0, -1, 1, -2, 0],
]

function hash(number) {
  let bits = Math.imul(number ^ (number >>> 16), 0x7feb352d)
  bits = Math.imul(bits ^ (bits >>> 15), 0x846ca68b)
  return (bits ^ (bits >>> 16)) >>> 0
}

const pitch = (scale, degree, dominant) => {
  const pos = ((degree % 7) + 7) % 7
  return Math.floor(degree / 7) * 12 + (dominant && pos === 6 ? 11 : scale[pos])
}

function chordTone(chord, aim) {
  let best = 0
  let distance = Infinity
  for (let degree = -2; degree <= 10; degree++) {
    const interval = (degree - chord + 14) % 7
    const gap = Math.abs(aim - degree)
    if ((interval === 0 || interval === 2 || interval === 4) && gap < distance) {
      best = degree
      distance = gap
    }
  }
  return best
}

// Сильная доля — мягкая бочка, ответ — щелчок по ободу. Восьмые шейкера
// чуть запаздывают. В конце фразы оставляем воздух перед повтором.
function percussion(add, family, meter, measure, variation) {
  const calm = family === 'snow' || family === 'lantern'
  const last = measure === BAR_COUNT - 1
  const turn = (measure + variation) % 4
  const kick = (n, strength) => add(n, 45, 0.72, strength, 'sine', 'kick')
  const rim = (n, strength) => add(n, 48, 0.46, strength, 'custom', 'rim')
  const shake = (n, strength) => add(n, 40, 0.38, strength, 'custom', 'shaker')
  kick(0, calm ? 0.12 : 0.165)
  if (last) {
    shake(1.07, 0.05)
    return
  }
  if (meter === 8) {
    rim(2, 0.11)
    kick(turn === 2 ? 3.5 : 4, 0.136)
    if (turn === 1) kick(5.5, 0.088)
    rim(6, 0.119)
    for (const beat of [1, 3, 5, 7]) shake(beat + 0.075, beat === 3 || beat === 7 ? 0.077 : 0.052)
  } else if (calm) {
    rim(2, 0.078)
    rim(4, 0.065)
    shake(turn % 2 ? 3.08 : 5.08, 0.066)
  } else {
    rim(3, 0.118)
    if (turn !== 0) kick(turn === 3 ? 4.5 : 2, 0.101)
    for (const beat of [1, 4, 5]) shake(beat + 0.05, beat === 5 ? 0.077 : 0.053)
  }
  if (measure === 3 || measure === 6) rim(meter - 0.5, 0.068)
}

// Восемь тактов — вопрос A, повтор A′, контраст B и разрешение V–I.
export function composeGardenScore(level) {
  const id = Number.isSafeInteger(level) && level > 0 ? level : 1
  const song = songFor(id)
  const family = song?.[1] ?? 'daily'
  const palette = palettes[family]
  const { scale, meter, chords, harp, bass, melody, rise, touch } = palette
  const key = song?.[2] ?? palette.key
  const step = song ? 30 / song[3] : palette.eighth
  const bar = meter * step
  const duration = BAR_COUNT * bar
  const lane = rhythms[meter]
  // Из номера карты получаем четыре ритмических рисунка для ответа на запев.
  const phrase = Math.imul(id, 1585) & 4095
  const rhythmA = phrase & 7
  const answerA = (phrase >>> 3) & 7
  const rhythmB = (phrase >>> 6) & 7
  const answerB = (phrase >>> 9) & 7
  const colors = hash(id)
  const motifA = colors % motifs.length
  const motifB = (motifA + 2 + ((colors >>> 7) % 9)) % motifs.length
  const center = 1 + ((colors >>> 13) % 4)
  const mainRhythms = [rhythmA, answerA, rhythmA, (answerA + 1 + (colors & 3)) & 7, rhythmB, answerB]
  const mainShapes = [
    motifA,
    (colors >>> 21) % motifs.length,
    motifA,
    (motifA + 7) % 12,
    motifB,
    (motifB + 4 + ((colors >>> 16) & 3)) % 12,
  ]

  const events = []
  const starts = []
  let previous
  for (let measure = 0; measure < BAR_COUNT; measure++) {
    const chord = chords[measure]
    const dominant = chord === 4
    const leadIn = measure === 6
    const home = measure === 7
    const tone = (degree) => key + pitch(scale, degree, dominant)
    starts.push(events.length)
    // Формат: секунды от начала, MIDI, секунды огибающей, уровень, волна, партия.
    const add = (eighth, midi, units, volume, wave, part) => {
      const length = Math.min(units * step, (meter - eighth) * step - 0.036)
      events.push([measure * bar + eighth * step, midi, length, volume, wave, part])
    }

    for (const eighth of home ? [0] : bass) {
      let note = tone(chord + (eighth ? 4 : 0)) - 12
      if (note > 55) note -= 12
      add(eighth, note, eighth ? 1.55 : 2.25, eighth ? 0.088 : 0.113, 'triangle', 'bass')
    }
    for (const [eighth, degree, length] of harp) {
      if (home && eighth >= meter - 3) continue
      const note = tone(chord + degree)
      add(eighth + 0.08, note > key + 15 ? note - 12 : note, length, 0.054, 'sine', 'harp')
    }
    if (measure === 3 || measure === 5 || home)
      add(home ? meter / 2 + 0.1 : meter - 1.15, tone(chord + 4) + 12, 1.05, 0.023, 'sine', 'air')

    // Общий запев десятка. На чётных уровнях ответ украшается затактом.
    // Следующие четыре такта — собственная вариация уровня.
    const hook = song && measure < 2 ? song[5 + measure] : null
    const pulse = hook
      ? [...hook].flatMap((v, i) => (v === '.' ? [] : [i]))
      : home
        ? [0, meter / 2]
        : leadIn
          ? [0, 2, meter - 2]
          : lane[mainRhythms[measure]]
    const grace = hook && measure === 1 && id % 2 === 0
    if (grace) pulse.splice(-1, 0, pulse.at(-1) - 0.5)
    const shape = motifs[mainShapes[measure] ?? motifA]
    const aim = center + (measure >= 4 ? rise : 0)
    const start = chordTone(chord, previous === undefined ? aim : Math.round((aim + previous) / 2))
    pulse.forEach((eighth, i) => {
      const last = i === pulse.length - 1
      const next = pulse[i + 1] ?? meter
      const target = Math.max(-2, Math.min(10, start + shape[i]))
      // Последняя ступень доминанты переходит в тонику, а в конце
      // остаётся тишина перед петлёй. Остальные фразы опираются на ноты аккорда.
      const degree = hook
        ? Number(hook[Math.ceil(eighth)]) + (eighth % 1 ? 1 : 0)
        : home
          ? 7
          : leadIn
            ? last
              ? 6
              : 4 + (i % 2) * 2
            : last
              ? chordTone(chord, target)
              : target
      const volume = touch * (i === 0 ? 1 : last ? 0.86 : 0.9)
      const gate = ['mallet', 'box'].includes(song?.[4]) ? 0.76 : 0.88
      add(
        eighth,
        tone(degree),
        Math.min(home ? 1.05 : 2.15, (next - eighth) * gate),
        volume,
        song ? 'custom' : melody,
        'lead'
      )
      if (song) events.at(-1).push(0, song[4])
      previous = degree
    })
    percussion(add, family, meter, measure, colors & 3)
  }
  events.sort((a, b) => a[0] - b[0])
  return { family, step, bar, duration, key, meter, chords, events, starts }
}

// Сторона А: двенадцать прозвучавших в саду «вопросов», по одному на плод.
// Сторона Б добавляет ответ флейты между щипками. В отличие от музыки уровня
// пьеса разрешается в тонику и затихает, не перезапускаясь.
const calls = [
  [4, 2, 4, 5, 7],
  [0, 1, 2, 4, 2],
  [2, 4, 3, 2, 1],
  [7, 4, 5, 4, 2],
  [0, 2, 4, 7, 6],
  [2, 1, 0, 2, 4],
  [4, 5, 7, 6, 5],
  [2, 3, 2, 1, 0],
  [0, 4, 2, 3, 4],
  [7, 5, 4, 2, 3],
  [4, 3, 1, 2, 4],
  [2, 0, 2, 4, 5],
]

export function composeRecord(page, duet) {
  const { meter, key, scale, eighth, melody } = palettes[familyByChapter[page]]
  const call = calls[stickers[page]]
  const events = []
  const bar = meter * eighth
  const chords = [0, page % 2 ? 5 : 3, 4, 0]
  chords.forEach((root, i) => {
    const pluck = (time, degree, length, loudness, wave, part) => {
      const note = key + pitch(scale, degree, root === 4)
      events.push([bar * i + time * eighth, note, length * eighth, loudness, wave, part])
    }
    pluck(0, root - 7, meter * 0.84, 0.14, 'sine', 'bass')
    pluck(1, root + 4, 1.8, 0.052, 'triangle', 'harp')
    if (i === 3) {
      pluck(0, 7, meter * 0.72, 0.13, melody, 'lead')
      pluck(2, 2, meter * 0.54, 0.07, 'sine', 'harp')
    } else {
      const rhythm = rhythms[meter][(page + i * 3) % 8]
      rhythm.forEach((time, j) => {
        const degree = i === 0 ? call[j] : i === 1 ? call[4 - j] + 1 : [4, 5, 6, 8, 6][j]
        const length = (rhythm[j + 1] ?? meter) - time
        pluck(
          time,
          j === 0 ? chordTone(root, degree) : degree,
          length * 0.9,
          j === 0 ? 0.14 : 0.108,
          melody,
          'lead'
        )
      })
    }
    if (duet) {
      const echo = [
        [9, 11],
        [10, 9],
        [8, 6],
        [4, 7],
      ][i]
      pluck(0.5, echo[0], 1.65, 0.061, 'sine', 'echo')
      pluck(meter / 2 + 0.5, echo[1], meter / 2 - 0.75, 0.072, 'sine', 'echo')
    }
  })
  events.sort((a, b) => a[0] - b[0])
  return { duration: bar * 4, events }
}
