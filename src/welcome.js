import { fruitIcon } from './board.js'
import { icon } from './icons.js'
import { formatTime } from './game.js'
import './welcome.css'

const basket =
  '<svg viewBox="0 0 64 64" aria-hidden="true" stroke-linejoin="round" stroke-linecap="round" stroke="#713512" stroke-width="3"><path fill="#ffb82d" d="M7 29L14 54Q15 58 21 58H43Q49 58 50 54L57 29Z"/><path stroke="#b96419" d="M21 36L24 50M32 36V50M43 36L40 50"/><rect x="4" y="23" width="56" height="10" rx="4" fill="#ffe268"/><path d="M15 25L26 8M49 25L38 8" stroke-width="9"/><path d="M15 25L26 8M49 25L38 8" stroke="#fff8cf" stroke-width="4"/></svg>'

export function welcome(save, daily, result, unavailable) {
  const { run } = save
  const progress = save.stars.length || run.level !== 1 || run.board.includes(-1) || run.assists || run.mixes
  const caption = result ? 'К итогам' : progress ? 'Продолжить' : 'Играть'
  const level = daily ? 'Задание дня' : 'Уровень ' + run.level
  const left = run.timeLeft > 0 && !result ? ' · ' + formatTime(run.timeLeft) : ''
  const stars = save.stars.reduce((sum, n) => sum + n, 0)
  const title = `<span class="garden-logo">Кото<span>сад</span>${icon('leaves')}</span>`
  const tiles = [6, 0, 2].map((id) => '<i>' + fruitIcon(id) + '</i>').join('')
  const warning = unavailable ? 'Сохранение недоступно. Ходы не записываются.' : ''
  const html = `<div class="welcome">
    <div class="welcome-score">
      <span role="img" aria-label="Звёзды · ${stars}">${icon('star')}${stars}</span>
      <span role="img" aria-label="Монеты · ${save.coins}">${icon('coin')}${save.coins}</span>
    </div>
    <div class="welcome-controls">
      <button class="round" data-act="volume" aria-pressed="${save.sound}" aria-label="Звук">${icon(save.sound ? 'sound' : 'muted')}</button>
      <button class="round" data-act="options" aria-label="Настройки">${icon('gear')}</button>
    </div>
    <div class="welcome-tiles" aria-hidden="true">${tiles}</div>
    <button class="welcome-play green" data-act="resume" aria-describedby="welcome-level">${caption}</button>
    <div id="welcome-level">${level}${left}</div>
    <nav aria-label="Главное меню">
      <button data-act="levels"><i class="blue">${icon('map')}</i>Мой сад</button>
      <button data-act="store"><i>${basket}</i>Магазин</button>
      <button data-act="rules"><i class="violet" aria-hidden="true">?</i>Как играть</button>
    </nav>
    <strong role="status">${warning}</strong>
  </div>`
  return { title, html }
}
