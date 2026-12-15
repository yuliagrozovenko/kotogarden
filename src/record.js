import { bouquetTrail, chapter, chapterFirst, chapterLast, gardens, LEVELS } from './game.js'

// Никакого отдельного кошелька, ключа или миграции: альбом строится по прогрессу кампании.
export function gardenRecord(save, page) {
  const track = chapter(Math.min(LEVELS, save.stars.length + 1))
  const { levels, missing, next } = bouquetTrail(save, page)
  return {
    available: page <= track,
    unlocked: track + 1,
    previousGoal: chapterFirst(page) - 1,
    total: levels.length,
    picked: levels.length - missing.length,
    duet: save.stars.length >= chapterLast(page) && !missing.length,
    next,
    name: gardens[page],
  }
}
