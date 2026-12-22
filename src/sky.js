import { blocked, LEVELS, remaining, timeLimit } from './game.js'

export function skyState(run) {
  const sky = run.sky
  if (
    run.level > LEVELS ||
    !Number.isSafeInteger(sky?.peak) ||
    sky.peak < 1 ||
    sky.peak > run.board.length / 3
  )
    return null
  return sky
}

export function burrOn(run, cells) {
  const sky = skyState(run)
  if (
    run.level < 3 ||
    !Number.isInteger(sky?.burr) ||
    !Number.isInteger(sky.turns) ||
    sky.turns < 1 ||
    sky.turns > 3 ||
    blocked(run, cells, sky.burr)
  )
    return -1
  return sky.burr
}

export function clearBurr(run) {
  if (!skyState(run)) return
  delete run.sky.burr
  delete run.sky.turns
}

// Падения считаются по новым тройкам, а не по времени и не по числу нажатий.
// Повтор той же тройки после отмены не порождает второй подарок.
export function advanceSky(run, cells, matched, replay) {
  const left = remaining(run)
  if (run.level > LEVELS || !left) return
  const prev = skyState(run)
  if (prev?.burr !== undefined && (burrOn(run, cells) < 0 || --prev.turns === 0)) clearBurr(run)
  const peak = run.board.length / 3 - left
  if (!matched || peak <= (prev?.peak ?? 0)) return
  const sky = (run.sky = prev || {})
  sky.peak = peak
  if (peak === 1 && !replay) sky.drop = 'star'
  else if (peak === 1 || peak === 3) sky.drop = 'bloom'
  else if (peak === 4 && timeLimit(run)) sky.drop = 'clock'
  else if (peak >= 5 && (peak - 5) % 3 === 0 && left >= 2) {
    const turn = (peak - 5) / 3
    if (turn % 2 || run.level < 3) sky.drop = 'bloom'
    else {
      const options = run.board.flatMap((f, id) => (!blocked(run, cells, id, peak) ? [id] : []))
      if (options.length > 1) {
        const plain = options.filter((id) => !cells[id].bud && !cells[id].key && !cells[id].sealKey)
        const list = plain.length ? plain : options
        sky.burr = list[(run.level * 7 + peak) % list.length]
        sky.turns = 3
        return 'burr'
      }
      return
    }
  } else return
  return sky.drop
}

export function falling(run) {
  const sky = skyState(run)
  if (!sky || !remaining(run)) return
  if (sky.drop === 'star' && sky.star !== true) return 'star'
  if (sky.drop === 'bloom') return 'bloom'
  if (sky.drop === 'clock' && Number.isSafeInteger(run.timeLeft) && run.timeLeft > 0 && timeLimit(run))
    return 'clock'
}

export function catchDrop(run) {
  const kind = falling(run)
  if (!kind || run.timeLeft === 0) return
  delete run.sky.drop
  let extra = 0
  if (kind === 'star') run.sky.star = true
  if (kind === 'clock') {
    extra = Math.min(8000, Math.max(0, timeLimit(run) - run.timeLeft))
    run.timeLeft += extra
  }
  if (kind === 'bloom') clearBurr(run)
  return { kind, extra }
}

// Монеты звезды начисляются вместе с первой победой на карте, до обновления звёзд.
export function starBonus(save) {
  const run = save.run
  return skyState(run)?.star === true && !remaining(run) && !save.stars[run.level - 1] ? 5 : 0
}
