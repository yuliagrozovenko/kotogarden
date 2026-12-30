import { featureNames } from './campaign.js'
import { advanceSky, burrOn, catchDrop, clearBurr, starBonus } from './sky.js'
import { skyDisplay } from './sky-ui.js'
import { songFor } from './songs.js'
import { levelPlan, openTriple, terrainGuide } from './goals.js'
import { boutique } from './boutique.js'
import { fittingPanel, gladePanel, paintFitting, paintGlade, playGlade } from './glade.js'
import './style.css'
import {
  blooms,
  bouquetTrail,
  blockers,
  assist,
  pick,
  LEVELS,
  LEGACY_LEVELS,
  isExpansion,
  chapter,
  chapterBouquets,
  canPlace,
  alternateLook,
  withLook,
  decorations,
  chapterFirst,
  chapterLast,
  season,
  seasons,
  traits,
  complete,
  fruitNames,
  layoutForRun,
  remaining,
  costs,
  start,
  today,
  gardens,
  stickers,
  slotCount,
  magicFruit,
  trayCapacity,
  slotMilestones,
  nextSlot,
  buySlot,
  prepareGarden,
  timeLimit,
  formatTime,
} from './game.js'
import { scatter, trajectory } from './fruit-motion.js'
import { celebrateTriple } from './triple.js'
import { welcome } from './welcome.js'
import { icon, paintIcons } from './icons.js'
import { createBoard, decoded, fruitIcon, motionPreference, reduced } from './board.js'
import { gardenRecord } from './record.js'
import { audioState, play, unlock, playRecord, stopRecord } from './audio.js'
import { demoPanel, mobileControls, syncDemo } from './rustore.js'
import { connect, storage } from './platform.js'

const $ = (id) => document.getElementById(id)
const modal = $('modal')
const prize = $('sky-drop')
const sky = skyDisplay(prize, document.querySelector('.targets'), $('effects'))
const pauses = new Set(['loading'])
let sdk,
  save,
  persist,
  isCurrent,
  dispose,
  draw,
  cells,
  toastTimer,
  tipTimer,
  busy = false,
  playing = false
const toolNames = { undo: 'Отмена', shuffle: 'Перемешать', magic: 'Собрать три' }
const toolHints = {
  undo: 'Вернуть последний ход',
  shuffle: 'Снять преграды, перемешать поле',
  magic: 'Собрать тройку из любых слоёв',
}
const colors = { undo: 'green', shuffle: 'blue', magic: 'violet' }
const badge = (n) => (n > 999 ? '999+' : n)
const capacity = () => trayCapacity(save, sdk.golden)
const daily = () => save.run.level > LEVELS
const finished = () => !remaining(save.run)
const full = () => save.run.tray.length >= capacity()
const expired = () => save.run.timeLeft === 0 && !finished()
// В сохранении только оставшиеся миллисекунды. Время вне поля не вычитаем.
let ticking = null,
  checkpoint = 0
function showTime() {
  const left = save.run.timeLeft ?? timeLimit(save.run)
  $('clock').hidden = !left && !expired()
  const label = formatTime(left)
  if ($('time').textContent !== label) $('time').textContent = label
  $('clock').classList.toggle('urgent', left <= 15000)
}
function tick(stop = false) {
  if (ticking === null) return
  const now = Math.floor(performance.now())
  const run = save.run
  run.timeLeft = Math.max(0, run.timeLeft - Math.max(0, now - ticking))
  ticking = stop || !run.timeLeft ? null : now
  showTime()
  if (stop || !run.timeLeft || now - checkpoint >= 5000) {
    checkpoint = now
    if (isCurrent(true)) persist(stop || !run.timeLeft)
  }
  if (expired() && !modal.open) timeUp()
}
setInterval(() => tick(), 200)
// Возврат из истории и видимость вкладки меняются независимо.
window.addEventListener('pagehide', () => pause('page', true))
window.addEventListener('pageshow', () => {
  pause('visibility', document.hidden)
  pause('page', false)
})

function sync() {
  if (!save) return
  const active = !pauses.size && !modal.open && !finished() && !full() && !expired()
  if (!active) tick(true)
  else if (save.run.timeLeft > 0 && ticking === null) ticking = checkpoint = Math.floor(performance.now())
  if (playing !== active) {
    sdk.gameplay(active)
    playing = active
  }
  audioState(save, pauses.size > 0, active, save.run.level)
  $('game').toggleAttribute('data-sky-paused', !active)
  $('game').inert = !!pauses.size
  modal.inert = !!pauses.size
}
// Возврат фокуса снимает лишь свою причину паузы: реклама или скрытая вкладка могут всё ещё держать игру.
function pause(source, value) {
  if (value) pauses.add(source)
  else pauses.delete(source)
  sync()
}
motionPreference.addEventListener('change', () => {
  if (!reduced()) return
  // CSS снимает свои эффекты по media query, но не Web Animations API.
  for (const id of ['score', 'effects'])
    for (const animation of $(id).getAnimations({ subtree: true })) animation.cancel()
  for (const animation of modal.querySelector('.glade-scene')?.getAnimations({ subtree: true }) ?? [])
    animation.cancel()
  $('effects').replaceChildren()
})
document.addEventListener('visibilitychange', () => pause('visibility', document.hidden))
document.addEventListener('contextmenu', (e) => e.preventDefault())
function soundGesture(e) {
  if (e.isTrusted && save?.sound && !pauses.size) unlock()
}
document.addEventListener(
  'pointerdown',
  (e) => {
    if (e.pointerType === 'mouse') soundGesture(e)
  },
  true
)
document.addEventListener(
  'pointerup',
  (e) => {
    if (e.pointerType !== 'mouse') soundGesture(e)
  },
  true
)
document.addEventListener(
  'keydown',
  (e) => {
    if (!e.repeat && (e.key === 'Enter' || e.key === ' ' || e.code === 'KeyM')) soundGesture(e)
  },
  true
)

function toast(message) {
  const notice = modal.open && modal.querySelector('.welcome [role="status"]')
  if (notice) {
    const previous = notice.textContent
    notice.textContent = message
    setTimeout(() => (notice.textContent = previous), 2200)
    return
  }
  clearTimeout(toastTimer)
  $('toast').textContent = message
  $('toast').className = 'visible'
  toastTimer = setTimeout(() => ($('toast').className = ''), 1800)
}

function sparkle(x, y, n = 9) {
  if (reduced()) return
  for (let i = 0; i < n; i++) {
    const p = document.createElement('span')
    const angle = Math.random() * Math.PI * 2
    const radius = 30 + Math.random() * 65
    p.innerHTML = icon('star')
    p.className = 'spark'
    p.style.cssText = 'left:' + x + 'px;top:' + y + 'px;width:' + (12 + Math.random() * 18) + 'px;'
    $('effects').append(p)
    const anim = p.animate(
      [
        { transform: 'translate(-50%,-50%) scale(.3)', opacity: 0 },
        { offset: 0.22, opacity: 1 },
        {
          transform:
            'translate(' +
            Math.cos(angle) * radius +
            'px,' +
            Math.sin(angle) * radius +
            'px) rotate(140deg) scale(.75)',
          opacity: 0,
        },
      ],
      { duration: 420 + Math.random() * 230, easing: 'ease-out' }
    )
    anim.onfinish = () => p.remove()
  }
}

function fly(rect, move) {
  const box = $('tray').children[move.slot].getBoundingClientRect()
  if (reduced()) return
  const el = document.createElement('span')
  el.className = 'flying'
  el.innerHTML = fruitIcon(move.fruit)
  el.style.cssText =
    'width:' + rect.width + 'px;height:' + rect.height + 'px;left:' + rect.left + 'px;top:' + rect.top + 'px;'
  $('effects').append(el)
  const { duration, frames } = trajectory(move.fruit, rect, box)
  scatter($('effects'), rect, move.fruit)
  const anim = el.animate(frames, { duration, easing: 'ease-in-out' })
  anim.onfinish = anim.oncancel = () => el.remove()
  if (move.matched) return celebrateTriple($('effects'), $('tray'), move.fruit, move.slot, duration)
  return duration
}

function gatherFlower(rect) {
  if (reduced() || daily() || save.flowers?.includes(save.run.level)) return
  const target = save.run.bouquet ? $('map') : $('tip').querySelector('.flower')
  if (!target) return
  const box = target.getBoundingClientRect()
  const el = document.createElement('span')
  el.className = 'flower harvest'
  el.innerHTML = icon('flower')
  const size = rect.width * 0.4
  const x = rect.x + rect.width * 0.8
  const y = rect.y + rect.height * 0.2
  el.style.cssText = `width:${size}px;left:${x - size / 2}px;top:${y - size / 2}px`
  $('effects').append(el)
  const dx = box.x + box.width / 2 - x
  const dy = box.y + box.height / 2 - y
  const animation = el.animate(
    [
      { transform: 'scale(1)' },
      { transform: `translate(${dx * 0.55}px, ${dy * 0.4 - size}px) rotate(60deg) scale(1.35)` },
      { transform: `translate(${dx}px, ${dy}px) rotate(140deg) scale(.5)`, opacity: 0.2 },
    ],
    { duration: 360, easing: 'ease-in-out' }
  )
  animation.onfinish = () => el.remove()
}

function climate(level) {
  const part = String(save.theme ?? season(level))
  if (document.body.dataset.season === part) return
  document.body.dataset.season = part
  $('air').replaceChildren()
  for (let i = 0; i < 16; i++) {
    const leaf = document.createElement('i')
    const side = i % 2 ? 73 : 0
    leaf.style.cssText =
      'left:' +
      (side + Math.random() * 27) +
      '%;animation-duration:' +
      (12 + Math.random() * 14) +
      's;animation-delay:-' +
      Math.random() * 20 +
      's'
    $('air').append(leaf)
  }
}
function hint(r, found) {
  const tips = $('tip')
  clearTimeout(tipTimer)
  tips.textContent = ''
  const { planted, left, limit } = blooms(r, cells)
  const terrain = traits(r.level)
  const flowers = left > 0 && !r.mixes
  const canEarn = flowers && found < limit && !daily() && !save.flowers?.includes(r.level)
  const order = r.target !== undefined && !save.stars[r.level - 1] && found < 5 && !r.delivered
  const target = order
    ? '<span class="target" role="img" aria-label="' +
      fruitNames[r.target] +
      '">' +
      fruitIcon(r.target) +
      '</span>'
    : ''
  if (r.level === 1 && !save.stars.length && !found) tips.textContent = 'Соберите 3 одинаковые плитки'
  else if (r.level === 1 && !save.stars.length && found === 1 && !r.tray.length) {
    tips.textContent = 'Теперь очистите всё поле'
    tipTimer = setTimeout(() => (tips.textContent = ''), 2500)
  } else if (terrain.opener && !found && !r.mixes && terrain.feature === 'soil')
    tips.textContent = 'Грядки: снимите соседей'
  else if (terrain.opener && !found && !r.mixes && terrain.feature === 'seal')
    tips.textContent = 'Капля открывает свою печать'
  else if (canEarn) {
    // В финале главы сроки букета и заказа идут одновременно.
    tips.innerHTML =
      '<span class="flower"' +
      (order ? ' role="img" aria-label="Цветки"' : '') +
      '>' +
      icon('flower') +
      '</span>' +
      (order ? '' : 'Цветки ') +
      (planted - left) +
      '/' +
      planted +
      ' до ' +
      limit +
      '-й тройки' +
      (order ? ' · ' + target + ' за ' + (5 - found) : '')
  } else if (order) {
    const left = 5 - found
    tips.innerHTML =
      'Заказ ' +
      target +
      ' за ' +
      left +
      (left === 5 ? ' троек' : left === 1 ? ' тройку' : ' тройки') +
      ' · +15 ' +
      icon('coin')
  } else if (flowers) tips.textContent = 'Соберите цветки · осталось ' + left
  else if (cells.some((c, i) => c.key && r.board[i] >= 0) && !r.mixes)
    tips.textContent = 'Снимите плитку с ключом'
  else if (!r.mixes && cells.some((c) => c.frost > found)) {
    const left = cells.find((c) => c.frost > found).frost - found
    tips.textContent = 'До таяния льда ' + left + (left === 1 ? ' тройка' : ' тройки')
  } else if (terrain.leaves && !found) tips.textContent = 'Под листьями спрятаны плоды'
  else if (r.delivered && !save.stars[r.level - 1]) tips.textContent = 'Заказ собран · +15 за победу'
  else if (r.tray.length >= capacity() - 2)
    tips.textContent = 'Свободных мест в лотке — ' + (capacity() - r.tray.length)
}
function update(animate = false) {
  const r = save.run
  const needed = r.board.length / 3,
    found = needed - remaining(r)
  if ($('coins').textContent !== String(save.coins)) {
    $('coins').textContent = save.coins
    $('coins').style.setProperty('--digits', String(save.coins).length)
  }
  const level = daily() ? 'Задание дня' : 'Уровень ' + r.level
  if ($('level').textContent !== level) $('level').textContent = level
  showTime()
  $('music').setAttribute('aria-pressed', String(save.music && save.sound))
  const terrain = traits(r.level).feature || ''
  if ($('game').dataset.terrain !== terrain) $('game').dataset.terrain = terrain
  const score = found + ' / ' + needed
  if ($('score').textContent !== score) {
    $('score').textContent = score
    $('progress').style.width = (100 * found) / needed + '%'
  }
  if ($('sound').getAttribute('aria-pressed') !== String(save.sound)) {
    $('sound').innerHTML = icon(save.sound ? 'sound' : 'muted')
    $('sound').setAttribute('aria-pressed', String(save.sound))
  }
  document.body.classList.toggle('fireflies', !!sdk.effect && !save.hideEffect)
  climate(r.level)
  hint(r, found)
  // У лотка меняются отдельные ячейки. Не пересоздаём соседние плоды при каждом нажатии.
  const tray = $('tray')
  const space = 'Лоток — свободно ' + Math.max(0, capacity() - r.tray.length) + ' из ' + capacity()
  if (tray.getAttribute('aria-label') !== space) {
    tray.setAttribute('aria-label', space)
    tray.title = space
  }
  const visible = slotCount + Number(!!sdk.golden)
  if (tray.childElementCount !== visible || tray.dataset.capacity !== String(capacity())) {
    tray.dataset.capacity = String(capacity())
    tray.className = sdk.golden ? 'gold' : ''
    tray.innerHTML = '<div class="slot"></div>'.repeat(capacity())
    for (let i = capacity(); i < visible; i++) {
      const slot = document.createElement('button')
      slot.className = 'slot sealed'
      const level = slotMilestones[i - 5] + 1
      slot.innerHTML = icon('padlock') + '<b>Ур. ' + level + '</b>'
      slot.title = 'Место ' + (i + 1) + ' · с уровня ' + level + ' или за монеты'
      slot.setAttribute('aria-label', slot.title)
      slot.onclick = () => slotOffer(i + 1)
      tray.append(slot)
    }
  }
  for (let i = 0; i < capacity(); i++) {
    const slot = tray.children[i]
    const fruit = r.tray[i]
    const name = fruitNames[fruit] ?? null
    if (slot.getAttribute('aria-label') === name) continue
    if (name === null) {
      slot.className = 'slot'
      slot.removeAttribute('aria-label')
      slot.replaceChildren()
    } else {
      slot.className = 'slot filled'
      slot.setAttribute('aria-label', name)
      slot.innerHTML = fruitIcon(fruit)
    }
  }
  for (const k of Object.keys(costs)) {
    const v = save.boosters[k]
    const label = toolNames[k] + ' · ' + v
    if ($(k).getAttribute('aria-label') === label) continue
    $(k).querySelector('span').dataset.count = badge(v) || '+'
    $(k).title = toolHints[k]
    $(k).setAttribute('aria-label', label)
  }
  draw(r, cells, animate)
  sky.render(r, cells)
  sync()
}
function commit(animate = false, effectTime = 0) {
  const limit = timeLimit(save.run)
  if (limit && save.run.timeLeft === undefined) save.run.timeLeft = limit
  if (finished() || full()) ticking = null
  const before = chapterBouquets(save)
  const slotsBefore = capacity()
  const bonus = starBonus(save)
  const result = finished() ? complete(save) : null
  if (result && bonus) {
    result.sky = bonus
    result.coins += bonus
    save.coins += bonus
  }
  if (result && capacity() > slotsBefore) result.unlocked = capacity()
  persist(!!result)
  update(animate)
  if (result || full()) {
    busy = true
    setTimeout(
      () => {
        busy = false
        if (result) {
          play('win')
          victory(result, chapterBouquets(save) > before)
        } else {
          play('full')
          failure()
        }
      },
      reduced() ? 0 : Math.max(effectTime, result ? 810 : 390)
    )
  }
}
function takeSky() {
  if (!playing || busy || modal.open || pauses.size || prize.hidden) return
  tick()
  if (expired()) return
  const rect = prize.firstElementChild.getBoundingClientRect()
  const got = catchDrop(save.run)
  if (!got) return
  const focused = prize === document.activeElement
  persist(true)
  update()
  play(got.kind)
  sky.burst(got.kind, rect)
  if (got.kind === 'star') toast('Звезда поймана · +5 монет за победу')
  if (got.kind === 'clock')
    toast('Вернули ' + (got.extra / 1000).toFixed(1).replace(/\.0$/, '').replace('.', ',') + ' с')
  if (got.kind === 'bloom') {
    const hint = openTriple(save.run, cells, capacity())
    if (hint) {
      draw.suggest(hint.ids)
      toast('Салют · ' + fruitNames[hint.fruit])
    } else toast('Салют! Пока нет открытой тройки')
  }
  if (focused && !document.activeElement?.classList.contains('suggested'))
    $('heading').focus({ preventScroll: true })
}
function select(id, rect) {
  if (busy || modal.open || pauses.size) return
  tick()
  if (expired()) return
  if (id === burrOn(save.run, cells)) {
    clearBurr(save.run)
    persist(true)
    update()
    sky.burst('burr', rect)
    play('burr')
    toast('Плитка свободна')
    return
  }
  const hadBouquet = save.run.bouquet
  const wasDelivered = save.run.delivered
  const move = pick(save.run, cells, id, capacity())
  if (!move) return
  draw.advanceSuggestion(id)
  if (cells[id].bud && !save.run.mixes) {
    sparkle(rect.left + rect.width / 2, rect.top + rect.height / 2, 6)
    if (!hadBouquet && save.run.bouquet) toast('Букет собран!')
    else if (!blooms(save.run, cells).left) toast('Все цветки собраны')
  }
  if (move.matched && !reduced()) {
    $('score').animate([{ scale: '1' }, { scale: '1.22' }, { scale: '1' }], { duration: 280 })
  }
  const order = !wasDelivered && save.run.delivered && !save.stars[save.run.level - 1]
  const flower = !hadBouquet && save.run.bouquet
  const key = cells[id].key && !save.run.mixes
  const cue = order ? 'order' : flower ? 'flower' : key ? 'key' : move.matched ? 'match' : 'tile'
  const stage = move.matched ? 3 : save.run.tray[move.slot - 1] === move.fruit ? 2 : 1
  play(cue, move.fruit, stage)
  if (order) toast('Заказ собран · +15 за победу')
  else if (key) toast('Замки открыты')
  const effectTime = fly(rect, move)
  afterPick(move.matched)
  commit(false, effectTime)
  if (cells[id].bud && !save.run.mixes) gatherFlower(rect)
}
function afterPick(matched) {
  const event = advanceSky(save.run, cells, matched, !!save.stars[save.run.level - 1])
  // Даже второй подряд цветок должен прилететь заново.
  if (event && event !== 'burr') delete prize.dataset.drop
  if (event === 'burr') toast('Коснитесь репейника, чтобы снять его')
  if (event === 'star' && save.run.level === 1) toast('Поймайте звезду · +5 за победу')
  if (event === 'bloom' && save.run.level <= 2) toast('Нажмите на цветок для подсказки')
}
function use(k) {
  if (busy || finished() || pauses.size) return
  tick()
  if (expired()) return
  if (k === 'undo' && !save.run.previous) return toast('Сначала сделайте ход')
  if (!save.boosters[k]) return shop()
  if (
    k === 'shuffle' &&
    save.run.tray.length === capacity() - 1 &&
    new Set(save.run.tray).size === save.run.tray.length
  )
    return toast('Сначала нажмите «Отмена» или «Собрать три»')
  const target = k === 'magic' ? magicFruit(save.run) : null
  const position = target == null ? -1 : save.run.tray.indexOf(target)
  if (!assist(save.run, cells, k, capacity())) return
  if (k === 'shuffle' || burrOn(save.run, cells) < 0) clearBurr(save.run)
  if (k === 'magic') afterPick(true)
  draw.suggest([])
  save.boosters[k]--
  play(k, target)
  if (k === 'magic' && !reduced())
    celebrateTriple($('effects'), $('tray'), target, Math.min(capacity() - 1, Math.max(0, position) + 2), 0)
  modal.close()
  commit(k === 'shuffle')
}
function enter(run) {
  ticking = null
  $('effects').replaceChildren()
  save.run = run
  cells = layoutForRun(run)
  persist(true)
  update(true)
  launch()
}
function go(level) {
  if (daily() && level <= LEVELS) {
    const stored = save.savedCampaign
    save.savedCampaign = null
    if (stored?.level === level && remaining(stored)) return enter(stored)
  } else if (!daily() && level > LEVELS) {
    save.savedCampaign = finished() || expired() ? start(Math.min(save.stars.length + 1, LEVELS)) : save.run
  }
  enter(start(level))
  if (level === chapterFirst(chapter(level)) && level !== 1 && !daily() && !save.stars[level - 1])
    toast('Новая глава · ' + gardens[chapter(level)])
}

const action = (id, label, color = 'green') =>
  '<button class="action ' + color + '" data-act="' + id + '">' + label + '</button>'
function show(title, html, handlers, closable = true) {
  if (busy) return
  modal.innerHTML =
    '<h1 id="modal-title">' +
    title +
    '</h1>' +
    (closable
      ? '<button class="round red close" data-act="close" aria-label="Закрыть">' + icon('close') + '</button>'
      : '') +
    html
  modal.onclick = (e) => {
    const button = e.target.closest('button')
    if (!button || button.disabled || pauses.size) return
    const act = button.dataset.act
    const handler = act === 'close' ? hide : handlers[act]
    if (handler) {
      if (act !== 'listen') play()
      handler(button, e)
    }
  }
  modal.oncancel = (e) => {
    e.preventDefault()
    if (closable) hide()
  }
  if (!modal.open) modal.showModal()
  modal.scrollTop = 0
  sync()
}
// Пока открыт раздел из главного меню, закрытие возвращает к его кнопке.
// Только явное начало, выбор уровня или продолжение выводит на поле.
let homeOrigin = ''
// Системное закрытие dialog иногда нельзя отменить. Скрытое поле без меню недопустимо.
modal.addEventListener('close', () => {
  if (homeOrigin && !modal.open) home(homeOrigin)
})
function home(focus = 'resume') {
  homeOrigin = focus
  document.body.classList.add('at-home')
  const open = (key, fn) => () => {
    homeOrigin = key
    fn()
    if (!modal.contains(document.activeElement)) focusDialogTitle()
  }
  const result = finished() || full() || expired()
  const { title, html } = welcome(save, daily(), result, sdk.progressUnavailable)
  show(
    title,
    html,
    {
      resume: launch,
      levels: open('levels', () => map()),
      store: open('store', () => shop()),
      rules: open('rules', fieldNotes),
      options: open('options', settings),
      volume: (_, event) => {
        toggleSound(event)
        home('volume')
      },
    },
    false
  )
  focusHome()
}
function focusHome() {
  if (modal.querySelector('.welcome'))
    modal.querySelector('[data-act="' + homeOrigin + '"]')?.focus({ preventScroll: true })
}
function launch() {
  homeOrigin = ''
  document.body.classList.remove('at-home')
  hide()
}
function hide() {
  if (homeOrigin) return home(homeOrigin)
  modal.close()
  sync()
  if (finished()) victory({ stars: save.run.assists === 0 ? 3 : save.run.assists <= 2 ? 2 : 1, coins: 0 })
  else if (expired()) timeUp()
  else if (full()) failure()
}

function accountInfo() {
  if (sdk.progressUnavailable)
    return (
      '<p class="small">Сохранение недоступно. Ходы не записываются. Проверьте подключение и обновите игру.</p>' +
      (sdk.authorized && sdk.service ? '<p class="small" id="account"></p>' : '')
    )
  const status = sdk.write ? 'Сохранение на платформе' : 'Сохранение на устройстве'
  if (
    (import.meta.env.MODE === 'yandex' ||
      import.meta.env.MODE === 'yandex-ads' ||
      import.meta.env.MODE === 'yandex-restore') &&
    sdk.login
  )
    return (
      '<p class="small">Войдите, чтобы продолжить игру на другом устройстве. Если у вас уже есть сохранение, загрузится оно.</p>' +
      action('login', 'Войти с Яндекс ID', 'blue')
    )
  if (!sdk.service) return '<p class="small">Гость · ' + status + '</p>'
  return (
    '<p class="small" id="account"></p>' +
    (sdk.profile && !sdk.name ? action('login', 'Показать имя из профиля', 'blue') : '')
  )
}

async function login() {
  pause('auth', true)
  let result = 'Вход отменён. Можно продолжить игру'
  try {
    if (
      (import.meta.env.MODE === 'yandex' ||
        import.meta.env.MODE === 'yandex-ads' ||
        import.meta.env.MODE === 'yandex-restore') &&
      sdk.login
    ) {
      if (await sdk.login()) {
        const guest = save
        dispose()
        const account = storage(sdk)
        ;({ state: save, persist, isCurrent, dispose } = account)
        prepareGarden(save)
        if (!account.existing && !sdk.progressUnavailable) {
          Object.assign(save, guest)
          persist(true)
        }
        cells = layoutForRun(save.run)
        update(true)
        result = sdk.progressUnavailable
          ? 'Сохранение недоступно. Ходы не записываются'
          : account.existing
            ? 'Загружен прогресс Яндекс ID'
            : 'Вход выполнен'
      }
    } else if (sdk.profile) {
      result = (await sdk.profile()) ? 'Профиль подключён' : 'Имя недоступно'
    }
  } catch {
    /* cancelling the platform window leaves the guest game intact */
  } finally {
    pause('auth', false)
  }
  hide()
  toast(result)
}

function themes() {
  const actions = { auto: () => choose(null) }
  const list = seasons
    .map((name, i) => {
      const locked = save.stars.length < i * 45
      actions[i] = () => {
        if (!locked) choose(i)
      }
      return (
        '<button class="season-choice" data-act="' +
        i +
        '" ' +
        (locked ? 'disabled' : '') +
        ' aria-pressed="' +
        (i === save.theme) +
        '">' +
        '<span>' +
        name +
        (locked ? ' · ' + (i * 45 + 1) + ' ур.' : '') +
        '</span></button>'
      )
    })
    .join('')
  function choose(n) {
    save.theme = n
    persist()
    climate(save.run.level)
    hide()
    toast(n === null ? 'Фон меняется по главам' : seasons[n])
  }
  show(
    'Времена года',
    '<p class="small">Первые 135 уровней открывают осень, зиму и весну. Можно оставить фон главы или выбрать свой.</p><div class="season-options">' +
      list +
      '</div>' +
      action('auto', 'Менять по главам'),
    actions
  )
}

function audioOptions() {
  const button = (id, label, on) =>
    '<button class="audio-switch" data-act="' +
    id +
    '" role="switch" aria-checked="' +
    on +
    '" aria-label="' +
    label +
    '"><span>' +
    label +
    '</span><b>' +
    (on ? 'Вкл' : 'Выкл') +
    '</b></button>'
  return (
    '<fieldset class="audio-options"><legend>Звук сада</legend><div>' +
    button('music', 'Музыка игры', save.music) +
    button('effects', 'Эффекты', save.effects !== false) +
    '</div>' +
    '<small>♫ ' +
    (songFor(save.run.level)?.[0] ?? 'Задание дня') +
    '</small>' +
    (save.sound ? '' : '<small>Общий звук выключен.</small>') +
    '</fieldset>'
  )
}

function changeAudio(type) {
  save[type] = type === 'effects' ? save.effects === false : !save.music
  $('music').setAttribute('aria-pressed', String(save.music && save.sound))
  persist()
  sync()
  settings()
  modal.querySelector('[data-act="' + type + '"]')?.focus({ preventScroll: true })
}

function settings() {
  show(
    homeOrigin ? 'Настройки' : 'Котосад',
    accountInfo() +
      (homeOrigin
        ? ''
        : action('resume', 'Продолжить') +
          action('home', 'Главное меню', 'blue') +
          action('restart', 'Начать заново', 'blue') +
          action('levels', 'Мой сад', 'blue')) +
      action('theme', 'Времена года', 'blue') +
      audioOptions() +
      (homeOrigin ? action('back', 'Главное меню') : action('rules', 'Как играть', 'violet')),
    {
      login,
      theme: themes,
      resume: hide,
      home: () => home(),
      back: hide,
      restart: () => confirmRestart(save.run.level),
      levels: () => map(),
      music: () => changeAudio('music'),
      effects: () => changeAudio('effects'),
      rules: fieldNotes,
    }
  )
  if ($('account')) {
    const label = sdk.authorized ? sdk.name || 'Вход выполнен' : 'Гость'
    $('account').textContent = sdk.service + ' · ' + label
    if (!sdk.progressUnavailable)
      $('account').textContent += ' · ' + (sdk.write ? 'Прогресс на платформе' : 'Прогресс на устройстве')
  }
}
// Памятка открывается внутри меню; возвращаем фокус на её исходную кнопку.
function fieldNotes() {
  const back = () => {
    if (homeOrigin) return hide()
    settings()
    modal.querySelector('[data-act="rules"]').focus()
  }
  show(
    'Как играть',
    '<article class="field-notes"><div class="sample-tray" role="img" aria-label="Три одинаковые клубники в лотке">' +
      [0, 0, 0].map((id) => '<i>' + fruitIcon(id) + '</i>').join('') +
      '</div><p><strong>Соберите три одинаковых плода.</strong> Брать их подряд необязательно. Тройка исчезнет из лотка. Очистите поле, пока в лотке есть место.</p>' +
      '<p>Светлую плитку можно взять. Чтобы открыть тёмную, снимите плитки над ней.</p>' +
      (import.meta.env.MODE === 'production' || import.meta.env.MODE === 'site'
        ? '<p>Нажмите на название уровня и выберите «Найти тройку», если кнопка доступна. Подсказка учитывает плоды в лотке и бесплатно подсвечивает недостающие плитки.</p>'
        : '') +
      '<p>Шестое место открывается после 3-го уровня, седьмое — после 8-го. Нажмите на замок, чтобы открыть место за монеты. С 11-го уровня игра идёт на время. Первый ход запускает часы, в меню они останавливаются.</p>' +
      '<details><summary>Подарки с неба и репейник</summary><p>Нажмите на падающий пузырёк, пока не прилетел следующий. Звезда добавит 5 монет при первой победе. Цветочный салют снимает репейник и показывает доступную тройку. Часы вернут до 8 секунд.</p><p>С 3-го уровня репейник накрывает плитку. Коснитесь его один раз или возьмите три другие плитки. Эти действия не тратят усилители.</p></details>' +
      '<details><summary>Замки, лёд и грядки</summary><p>Ключ открывает замок. Тройки растапливают лёд. Нажмите закрытую грядку, чтобы увидеть соседей, которых нужно снять. Капля открывает печать с тем же номером. Перемешивание снимает эти преграды.</p></details>' +
      '<details><summary>Цветки и заказы кота</summary><p>С четвёртого уровня собирайте цветки до указанной тройки. Первая победа с букетом на этой карте даёт одну отмену. Собранные цветки снимают лозу даже после срока; перемешивание тоже её снимает.</p><p>За пропущенным букетом можно вернуться: после победы в главе откройте «Мой сад» → «За букетом».</p><p>Для заказа кота соберите нужную тройку в числе первых пяти. За первую победу с заказом вы получите 15 монет.</p></details>' +
      '<details><summary>Звёзды и награды</summary><p>Победа без помощников даёт три звезды, с одним или двумя помощниками — две, с тремя и более — одну. Каждая новая звезда приносит 10 монет. За пять уровней — бонус, за главу — наклейка.</p></details></article>' +
      action('back-rules', 'Назад в меню'),
    { 'back-rules': back },
    false
  )
  modal.oncancel = (e) => {
    e.preventDefault()
    back()
  }
  focusDialogTitle()
}
function confirmRestart(level) {
  show(
    level === save.run.level ? 'Начать заново?' : 'Перейти на уровень ' + level + '?',
    '<p>Текущая раскладка будет сброшена. Потраченные бонусы не вернутся.</p>' +
      action('yes', 'Начать заново') +
      action('no', 'Отмена', 'blue'),
    { yes: () => go(level), no: hide }
  )
}
function goalLine(symbol, title, detail, status = '', kind = '') {
  return (
    '<li class="level-goal ' +
    kind +
    '"><i class="goal-icon">' +
    symbol +
    '</i><div><strong>' +
    title +
    '</strong><small>' +
    detail +
    '</small></div>' +
    (status ? '<b class="goal-value">' + status + '</b>' : '') +
    '</li>'
  )
}

function showGoals(preview = null, page = preview?.page) {
  if (busy) return
  const r = preview ? start(preview.level) : save.run
  const positions = preview ? layoutForRun(r) : cells
  const plan = levelPlan(r, positions, save)
  const label = plan.daily ? 'Задание дня' : 'Уровень ' + r.level + ' · ' + gardens[chapter(r.level)]
  const order = plan.order
  const bouquet = plan.bouquet
  let html = '<p class="goal-context small">' + label + '</p><ul class="level-goals">'
  html += goalLine(
    icon('plan'),
    'Очистить поле',
    timeLimit(r)
      ? 'Соберите тройки за ' + formatTime(timeLimit(r)) + '. Отсчёт с первого хода. В меню время не идёт.'
      : 'Главная цель: собрать все тройки.',
    plan.made + ' / ' + plan.total
  )
  if (order) {
    const detail = {
      active: 'Соберите в числе первых 5 троек. Награда за победу: 15 монет.',
      ready: 'Заказ готов. Выиграйте, чтобы получить 15 монет.',
      late: 'Первые пять троек уже собраны. Выиграть уровень можно без заказа.',
      repeat: '15 монет за заказ можно получить только при первой победе.',
    }[order.state]
    html += goalLine(
      fruitIcon(order.fruit),
      'Заказ кота · ' + fruitNames[order.fruit].toLowerCase(),
      detail,
      order.state === 'active' ? 'ещё ' + (5 - plan.made) : order.state === 'ready' ? 'Готов' : '',
      'goal-order'
    )
  }
  if (bouquet) {
    const detail = {
      active: 'Соберите все цветки до ' + bouquet.limit + '-й тройки. За победу с первым букетом +1 отмена.',
      ready: 'Букет собран. Выиграйте, чтобы добавить его в коллекцию и получить отмену.',
      owned: 'Этот букет уже в коллекции. Цветки всё ещё помогают снимать лозу.',
      late: 'Букет не засчитается в этой партии. Его можно собрать при повторе.',
    }[bouquet.state]
    html += goalLine(
      icon('flower'),
      'Собрать букет',
      detail,
      bouquet.gathered + ' / ' + bouquet.planted,
      'goal-bouquet'
    )
  }
  if (plan.daily) {
    html += goalLine(
      icon('coin'),
      'Награда дня',
      plan.dailyReward ? 'За первую победу: 60 монет и помощник.' : 'Награда за эту карту уже получена.'
    )
  }
  html += '</ul>'
  if (plan.terrain.length)
    html +=
      '<details class="goal-guide"><summary>Преграды на поле · ' +
      plan.terrain.length +
      '</summary><dl>' +
      plan.terrain
        .map(
          ({ kind, count }) =>
            '<dt>' +
            terrainGuide[kind][0] +
            ' <span>· ' +
            count +
            '</span></dt><dd>' +
            terrainGuide[kind][1] +
            '</dd>'
        )
        .join('') +
      '</dl></details>'

  const handlers = { resume: launch }
  if (preview) {
    handlers.begin = preview.begin
    html += action('begin', 'Играть')
  } else {
    const hint = openTriple(r, cells, capacity(), order?.state === 'active' ? order.fruit : undefined)
    if (hint) {
      handlers.hint = () => {
        launch()
        draw.suggest(hint.ids)
        toast(
          'Тройка · ' +
            fruitNames[hint.fruit].toLowerCase() +
            (hint.held ? ' · в лотке уже ' + hint.held : '')
        )
      }
      html += action('hint', 'Найти тройку', 'blue')
    } else {
      html +=
        '<p class="small goal-no-match">Из открытых плиток сейчас не собрать тройку, которая поместится в лоток.</p>'
    }
    html += action('resume', 'К игре')
  }
  if (page !== undefined) {
    handlers.map = () => {
      map(page)
      modal.querySelector('[data-act="' + r.level + '"]')?.focus()
    }
    html += action('map', 'Назад к карте', 'blue')
  }
  show('Цели уровня', html, handlers)
  // Если карточка заменила карту внутри открытого окна, старой кнопки уже нет.
  focusDialogTitle()
}

const queuedGlade = 'Локальная копия недоступна. Запись на платформе пока не подтверждена.'
const gladeLocked = () => !!(sdk.progressUnavailable || sdk.conflict || sdk.uncertain)

function writeGlade(field, value) {
  const previous = save[field]
  if (value) save[field] = value
  else delete save[field]
  const status = persist(true)
  if (!status) {
    if (previous === undefined) delete save[field]
    else save[field] = previous
  }
  return status
}

function focusDialogTitle() {
  const title = $('modal-title')
  title.tabIndex = -1
  title.focus({ preventScroll: true })
}

function fitting(back) {
  let key = save.glade?.[0] ?? 'l'
  let alt = alternateLook(save, key)
  const paint = (message) => paintFitting(modal, save, key, alt, gladeLocked(), message)
  const handlers = {
    'look-0': () => {
      alt = false
      paint()
    },
    'look-1': () => {
      alt = true
      paint()
    },
    'cancel-fit': () => back(),
    'save-look': () => {
      const looks = withLook(save, key, alt)
      if (gladeLocked() || looks === undefined) return paint()
      if (!isCurrent())
        return paint('Сохранение на устройстве изменилось или недоступно. Обновите игру перед сменой стиля.')
      const status = writeGlade('gladeLooks', looks)
      if (!status) return paint('Сохранить не удалось. На поляне остался прежний вид.')
      back(
        status === 'queued'
          ? queuedGlade
          : sdk.write
            ? 'Стиль сохранён на устройстве. Площадка пока не подтвердила запись.'
            : 'Стиль сохранён. Его можно поменять снова.'
      )
    },
  }
  for (const id of Object.keys(decorations))
    handlers['fit-' + id] = () => {
      if (key !== id) {
        key = id
        alt = alternateLook(save, key)
      }
      paint()
    }
  show(
    'Примерка украшений',
    fittingPanel(save, action('cancel-fit', 'Отмена', 'blue') + action('save-look', 'Сохранить')),
    handlers,
    false
  )
  paint()
  modal.oncancel = (e) => {
    e.preventDefault()
    back()
  }
  focusDialogTitle()
}

function glade(back, backLabel, notice) {
  const leave = () => {
    back()
    modal.querySelector('[data-act="glade"]').focus()
  }
  const handlers = {
    back: leave,
    fitting: () =>
      fitting((message) => {
        glade(back, backLabel, message)
        modal.querySelector('[data-act="fitting"]').focus()
      }),
  }
  for (const id of Object.keys(decorations)) {
    handlers['place-' + id] = () => {
      if (!save.glade?.includes(id)) {
        if (gladeLocked() || !canPlace(save, id)) return paintGlade(modal, save, gladeLocked())
        const status = writeGlade('glade', (save.glade ?? '') + id)
        if (!status) return paintGlade(modal, save, true)
        paintGlade(modal, save, false)
        if (status === 'queued') modal.querySelector('.glade-note').textContent = queuedGlade
      }
      if (!reduced()) playGlade(modal, id)
    }
  }
  show(
    'Поляна кота',
    '<div class="glade-content">' +
      gladePanel(save) +
      '<div class="glade-footer">' +
      action('fitting', 'Примерить стиль', 'blue') +
      action('back', backLabel) +
      '</div></div>',
    handlers,
    false
  )
  paintGlade(modal, save, gladeLocked())
  if (notice) modal.querySelector('.glade-note').textContent = notice
  modal.oncancel = (e) => {
    e.preventDefault()
    leave()
  }
  focusDialogTitle()
}

// Альбом — вложенная страница того же dialog, не отдельное окно.
// После нескольких отмен браузер может прислать неотменяемый cancel.
// Внутри альбома Escape выполняет именно кнопку возврата. На карте и
// в остальных окнах оставляем обычное закрытие диалога браузером.
modal.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || e.defaultPrevented || modal.inert) return
  const back = modal.querySelector('[data-act="back-records"], [data-act="back-rules"]')
  if (!back) return
  e.preventDefault()
  if (!e.repeat) back.click()
})

function records(origin, page, focus, solo = false) {
  stopRecord()
  const card = gardenRecord(save, page)
  const count = gardens.length
  const duet = card.duet && !solo
  const target = card.unlocked - 1
  const back = (n) => {
    stopRecord()
    map(n)
    modal.querySelector('[data-act="records"]').focus()
  }
  const open = (delta, id) => records(origin, (page + delta + count) % count, id)
  let running = false
  const playback = (active, failed = false) => {
    running = active
    const listen = modal.querySelector('[data-act="listen"]')
    listen.textContent = active ? 'Остановить' : 'Слушать'
    modal.querySelector('.record-view').classList.toggle('spinning', active)
    modal.querySelector('.record-state').textContent = failed
      ? 'Звук недоступен. Попробуйте ещё раз.'
      : active
        ? duet
          ? 'Играет дуэт'
          : 'Играет соло'
        : 'Только по кнопке · Фон без изменений'
  }
  const handlers = {
    'back-records': () => back(origin),
    'record-map': () => back(page),
    'record-latest': () => records(origin, target, 'listen'),
    'record-prev': () => open(-1, 'record-prev'),
    'record-next': () => open(1, 'record-next'),
    'record-side': () => records(origin, page, 'record-side', !solo),
    listen: (_, e) => {
      if (!e.isTrusted || !card.available || !save.sound) return
      if (running) return stopRecord()
      playback(true)
      playRecord(page, duet, (failed) => playback(false, failed))
    },
  }
  const status = !card.available
    ? 'Пройдите уровень ' + card.previousGoal + ', чтобы открыть пластинку.'
    : card.duet
      ? 'Все букеты собраны. Открыт дуэт!'
      : 'Для дуэта завершите главу со всеми букетами: ' + card.picked + ' из ' + card.total + '.'
  const guide = !card.available
    ? 'Пластинка пока закрыта'
    : !save.sound
      ? 'Включите звук на игровом поле'
      : 'Только по кнопке · Фон без изменений'
  show(
    'Пластинки сада',
    `<section class="record-panel">
      <div class="record-view" aria-hidden="true" data-grove="${season(chapterFirst(page))}">
        <div class="record-disc"><i>${card.available ? fruitIcon(stickers[page]) : icon('lock')}</i></div>
        <div class="record-arm"></div>
        <div class="record-notes"><span>♪</span><span>♫</span><span>♪</span></div>
      </div>
      <div class="record-info" aria-live="polite" aria-atomic="true">
        <span>№ ${page + 1} · Открыто ${card.unlocked} из ${count}</span>
        <h2>${card.name}</h2>
        <p class="small">${status}</p>
      </div>
      <div class="record-controls">
        <button class="round" data-act="record-prev" aria-label="Предыдущая пластинка">‹</button>
        <button class="action green" data-act="listen" ${!card.available || !save.sound ? 'disabled' : ''}>Слушать</button>
        <button class="round" data-act="record-next" aria-label="Следующая пластинка">›</button>
      </div>
      <p class="record-state small" role="status">${guide}</p>
      ${card.duet ? action('record-side', duet ? 'Версия: дуэт · Выбрать соло' : 'Версия: соло · Выбрать дуэт', 'violet') : ''}
      ${!card.available ? action('record-latest', 'К открытой пластинке № ' + card.unlocked, 'blue') : page !== origin || card.next ? action('record-map', card.next ? 'К букетам главы ' + (page + 1) : 'К главе ' + (page + 1), 'blue') : ''}
      ${action('back-records', 'Назад к карте', 'blue')}
    </section>`,
    handlers,
    false
  )
  modal.oncancel = (e) => {
    if (!e.cancelable) {
      stopRecord()
      modal.addEventListener('close', sync, { once: true })
      return
    }
    e.preventDefault()
    back(origin)
  }
  const button = focus && modal.querySelector('[data-act="' + focus + '"]:enabled')
  if (button) button.focus()
  else focusDialogTitle()
}

const trailLabel = (level) => 'За букетом · уровень ' + level
const chapterGroups = [0, 12, 23, gardens.length]
const bouquetCount = Array.from({ length: LEVELS }, (_, i) => traits(i + 1).bloom).filter(Boolean).length
function map(page = chapter(daily() ? save.savedCampaign?.level || 1 : save.run.level)) {
  const unlocked = Math.min(LEVELS, save.stars.length + 1)
  const first = chapterFirst(page),
    last = chapterLast(page),
    size = last - first + 1,
    terrain = traits(first),
    group = page < 12 ? 0 : page < 23 ? 1 : 2,
    groupFirst = chapterGroups[group]
  const trail = bouquetTrail(save, page)
  const visit = (n) => {
    if (!daily() && !finished() && !expired() && (save.run.board.includes(-1) || save.run.mixes))
      confirmRestart(n)
    else go(n)
  }
  const handlers = {
    prev: () => map((page + gardens.length - 1) % gardens.length),
    next: () => map((page + 1) % gardens.length),
    glade: () => glade(() => map(page), 'Назад к карте'),
    records: () => records(page, page),
    daily: () => (daily() ? go(save.savedCampaign?.level || unlocked) : go(today())),
  }
  if (trail.next) handlers.trail = () => visit(trail.next)
  const groups =
    save.stars.length < LEGACY_LEVELS && group === 0
      ? ''
      : '<nav class="districts" aria-label="Группы глав">' +
        chapterGroups
          .slice(0, -1)
          .map((a, i) => {
            const b = chapterGroups[i + 1]
            handlers['area-' + i] = () => {
              map(a)
              modal.querySelector('[data-act="area-' + i + '"]')?.focus()
            }
            return (
              '<button data-act="area-' +
              i +
              '" aria-pressed="' +
              (i === group) +
              '" aria-label="Главы с ' +
              (a + 1) +
              ' по ' +
              b +
              '">' +
              (a + 1) +
              '–' +
              b +
              '</button>'
            )
          })
          .join('') +
        '</nav>'
  const album = stickers
    .slice(groupFirst, chapterGroups[group + 1])
    .map((f, index) => {
      const i = groupFirst + index
      const action = 'chapter-' + i
      handlers[action] = () => {
        map(i)
        modal.querySelector('[data-act="' + action + '"]')?.focus()
      }
      return (
        '<button class="chapter-pin' +
        (i === page ? ' current' : '') +
        '" data-act="' +
        action +
        '" aria-label="Глава ' +
        (i + 1) +
        ': ' +
        gardens[i] +
        '" aria-current="' +
        (i === page) +
        '">' +
        '<span class="' +
        (save.stars.length < chapterLast(i) ? 'off' : '') +
        '">' +
        fruitIcon(f) +
        '</span></button>'
      )
    })
    .join('')
  const levels = Array.from({ length: size }, (_, i) => {
    const n = first + i
    handlers[n] = () => {
      if (save.run.level === n && !finished() && !expired()) return showGoals(null, page)
      showGoals({ level: n, page, begin: () => visit(n) })
    }
    const label = n > unlocked ? icon('lock') : n + '<span>' + stars(save.stars[n - 1] || 0) + '</span>'
    const marked = save.stars[n - 1] && trail.levels.includes(n)
    const missed = trail.missing.includes(n)
    return (
      '<button ' +
      (n > unlocked ? 'disabled' : '') +
      ' data-act="' +
      n +
      '" aria-label="Уровень ' +
      n +
      (marked ? (missed ? ' · Букет не собран' : ' · Букет собран') : '') +
      '" class="level ' +
      (n === unlocked ? 'green' : '') +
      '">' +
      label +
      (marked ? '<i class="flower ' + (missed ? 'missed' : 'earned') + '">' + icon('flower') + '</i>' : '') +
      '</button>'
    )
  }).join('')
  const progress = Math.max(0, Math.min(size, save.stars.length - first + 1))
  const left = 5 - (progress % 5)
  const next =
    progress < size
      ? 'До подарка ' + left + (left === 5 ? ' уровней' : left === 1 ? ' уровень' : ' уровня')
      : 'Наклейка получена'
  show(
    'Мой сад',
    '<p class="small">Букеты · ' +
      (save.flowers?.length || 0) +
      ' из ' +
      bouquetCount +
      ' · В главе ' +
      (trail.levels.length - trail.missing.length) +
      '/' +
      trail.levels.length +
      '</p><div class="grove">' +
      seasons[season(first)] +
      ' · ' +
      (page + 1) +
      ' / ' +
      gardens.length +
      ' ' +
      icon('star') +
      save.stars.reduce((sum, n) => sum + n, 0) +
      '<button class="glade-launch record-launch" data-act="records"><span aria-hidden="true">♫</span> Пластинки</button></div>' +
      groups +
      '<div class="album">' +
      album +
      '</div>' +
      '<div class="pageturn"><button class="round" data-act="prev" aria-label="Назад">‹</button><h2>' +
      gardens[page] +
      '</h2><button class="round" data-act="next" aria-label="Вперёд">›</button></div>' +
      (terrain.feature ? '<p class="small chapter-feature">' + featureNames[terrain.feature] + '</p>' : '') +
      '<div class="lvls">' +
      levels +
      '</div><div class="chapter-art chapter-awards"><i>' +
      fruitIcon(stickers[page]) +
      '</i><div>' +
      progress +
      ' / ' +
      size +
      ' · ' +
      next +
      '</div><button class="glade-launch" data-act="glade">' +
      icon('flower') +
      'Поляна</button></div>' +
      (trail.next ? action('trail', trailLabel(trail.next), 'blue') : '') +
      action(
        'daily',
        daily()
          ? 'Вернуться в сад'
          : save.daily >= today()
            ? 'Повторить задание дня'
            : 'Задание дня +60 ' + icon('coin'),
        'violet'
      ),
    handlers
  )
}
function stars(n) {
  return [1, 2, 3]
    .map((i) => '<span class="' + (i > n ? 'off' : '') + '">' + icon('star') + '</span>')
    .join('')
}
function victory(result, newBouquet = false) {
  const chapterEnd = !daily() && save.run.level === chapterLast(chapter(save.run.level))
  const last = save.run.level === LEVELS
  const trail = daily() ? null : bouquetTrail(save, chapter(save.run.level))
  const missing = trail?.next
  const follows = missing === save.run.level + 1
  const retry = missing === save.run.level
  const label = daily() ? 'Вернуться в сад' : last ? 'Мой сад' : 'Следующий уровень'
  const reward = result.coins ? '<div class="stat">+' + result.coins + icon('coin') + '</div>' : ''
  show(
    daily() ? 'Задание выполнено' : last ? 'Сад собран' : 'Урожай собран',
    '<div class="stars">' +
      stars(result.stars) +
      '</div>' +
      reward +
      (result.sky ? '<p class="small">В том числе 5 монет за пойманную звезду</p>' : '') +
      (result.unlocked ? '<p class="new-place">Открыто место №' + result.unlocked + ' в лотке!</p>' : '') +
      (save.run.timeLeft > 0
        ? '<p class="small">Запас времени · ' + formatTime(save.run.timeLeft) + '</p>'
        : '') +
      (result.bouquet ? '<p>Букет в коллекции · +1 отмена</p>' : '') +
      (result.bouquet && trail && !trail.missing.length
        ? '<p class="full-bloom">Все букеты главы собраны!</p>'
        : '') +
      (result.tip ? '<p class="small">В том числе 15 монет за заказ</p>' : '') +
      (result.gift && !daily() && save.run.level < LEGACY_LEVELS && save.run.level % 45 === 0
        ? '<p>Новый фон · ' + seasons[season(save.run.level + 1)] + '</p>'
        : '') +
      (result.gift ? '<p>Подарок · ' + toolNames[result.gift] + ' +1</p>' : '') +
      (!daily() && traits(save.run.level).boss
        ? '<div class="chapter-art"><i>' +
          fruitIcon(stickers[chapter(save.run.level)]) +
          '</i>Наклейка в саду · ' +
          fruitNames[stickers[chapter(save.run.level)]] +
          '</div>'
        : '') +
      action('next', follows ? trailLabel(missing) : label) +
      (chapterEnd ? action('glade', newBouquet ? 'Букет главы · На поляну' : 'Поляна кота', 'blue') : '') +
      (missing && !follows && !retry ? action('trail', trailLabel(missing), 'blue') : '') +
      action('replay', retry ? 'Ещё раз за букетом' : 'Сыграть ещё', 'blue') +
      action('home', 'Главное меню', 'blue'),
    {
      home: () => home(),
      next: () => (daily() ? go(save.savedCampaign?.level || 1) : last ? map() : go(save.run.level + 1)),
      glade: () => glade(() => victory(result, newBouquet), 'К итогам уровня'),
      trail: () => go(missing),
      replay: () => go(save.run.level),
    },
    false
  )
}
function timeUp() {
  play('full')
  show(
    'Время вышло',
    '<p>Осталось собрать троек · ' +
      remaining(save.run) +
      '</p><p class="small">На новую попытку у вас ' +
      formatTime(timeLimit(save.run)) +
      '. Часы пойдут с первого хода.</p>' +
      action('again', 'Попробовать снова') +
      action('levels', 'Мой сад', 'blue') +
      action('home', 'Главное меню', 'blue'),
    { again: () => go(save.run.level), levels: () => map(), home: () => home() },
    false
  )
}

function slotOffer(requested, back = hide) {
  const offer = nextSlot(save, sdk.golden)
  if (!offer || busy) return
  const canPay = save.coins >= offer.cost && !gladeLocked()
  const detail = requested > offer.number ? 'Сначала откройте место №' + offer.number + '. ' : ''
  show(
    'Место №' + offer.number,
    '<div class="unlock-art">' +
      icon('padlock') +
      '</div><p>' +
      detail +
      'Пройдите уровень ' +
      offer.after +
      ' или откройте место сейчас за монеты.</p>' +
      '<p class="small">У вас ' +
      save.coins +
      ' монет · место останется в саду</p>' +
      (canPay
        ? action('unlock-slot', 'Открыть за ' + offer.cost + ' ' + icon('coin'))
        : '<p role="status">' +
          (gladeLocked() ? 'Дождитесь сохранения прогресса' : 'Не хватает монет · нужно ' + offer.cost) +
          '</p>') +
      action('back', 'Назад', 'blue'),
    {
      back,
      'unlock-slot': () => {
        if (!canPay || gladeLocked() || !isCurrent(true))
          return notice('Обновите игру, чтобы сверить прогресс')
        const coins = save.coins,
          previous = save.traySlots
        if (!buySlot(save, offer.number, sdk.golden)) return
        const status = persist(true)
        if (!status) {
          save.coins = coins
          save.traySlots = previous
          return notice('Не удалось сохранить покупку')
        }
        update()
        hide()
        if (!homeOrigin) {
          const rect = $('tray').children[offer.number - 1].getBoundingClientRect()
          sparkle(rect.x + rect.width / 2, rect.y + rect.height / 2, 12)
          $('heading').focus({ preventScroll: true })
        }
        if (status === 'queued') {
          show(
            'Сохранение места',
            '<p>' + queuedGlade + '</p>' + action('back', homeOrigin ? 'Главное меню' : 'К игре'),
            { back: hide }
          )
        } else toast('Место №' + offer.number + ' открыто')
      },
    }
  )
  focusDialogTitle()
  function notice(text) {
    modal.querySelector('p.small').textContent = text
  }
}
function failure() {
  show(
    'Лоток заполнен',
    '<p>Освободите место или попробуйте собрать урожай заново.</p>' +
      (nextSlot(save, sdk.golden) ? action('space', 'Открыть ещё место') : '') +
      (save.run.previous ? action('undo', 'Отменить ход · ' + save.boosters.undo, 'blue') : '') +
      action('magic', 'Собрать тройку · ' + save.boosters.magic, 'violet') +
      action('again', 'Начать заново') +
      action('home', 'Главное меню', 'blue'),
    {
      home: () => home(),
      space: () => slotOffer(),
      undo: () => use('undo'),
      magic: () => use('magic'),
      again: () => go(save.run.level),
    },
    false
  )
}

function shop(message = '') {
  if (sdk.progressUnavailable) {
    show(
      'Магазин недоступен',
      '<p>Завершите сверку сохранения: проверьте подключение и обновите игру.</p>' +
        (sdk.golden ? '<p>Золотой лоток активен</p>' : '') +
        (sdk.effect ? '<p>Оформление «Светлячки» доступно</p>' : '') +
        action('back', homeOrigin ? 'Главное меню' : 'К игре'),
      { back: hide }
    )
    return
  }

  const handlers = {}
  let html = '<div class="stat">' + icon('coin') + save.coins + '</div>'
  const offer = nextSlot(save, sdk.golden)
  if (offer) {
    html += action('space', 'Место №' + offer.number + ' · ' + offer.cost + ' ' + icon('coin'), 'blue')
    handlers.space = () => slotOffer(offer.number, () => shop())
  }
  for (const [name, cost] of Object.entries(costs)) {
    html +=
      '<div class="shoprow"><span class="tilebtn ' +
      colors[name] +
      '" data-count="' +
      badge(save.boosters[name]) +
      '" role="img" aria-label="В запасе: ' +
      save.boosters[name] +
      '">' +
      icon(name) +
      '</span>' +
      '<div>' +
      toolNames[name] +
      '<div class="small">' +
      toolHints[name] +
      '</div></div>' +
      action(name, cost + ' ' + icon('coin')) +
      '</div>'
    handlers[name] = () => {
      if (save.coins < cost) return shop('Не хватает монет. Соберите больше звёзд')
      save.boosters[name]++
      save.coins -= cost
      persist(true)
      update()
      shop('Получено +1 · ' + toolNames[name])
    }
  }
  if (sdk.ad && !sdk.golden) {
    html += action('ad', 'Смотреть рекламу · +40 ' + icon('coin'), 'blue')
    handlers.ad = () =>
      external(async () => {
        if (!(await sdk.ad())) return 'Просмотр не завершён'
        save.coins += 40
        persist(true)
        return 'Получено 40 монет'
      })
  }
  const cabinet = boutique({
    sdk,
    save,
    actions: handlers,
    button: action,
    run: external,
    redraw: () => {
      update()
      shop()
    },
    store: persist,
  })
  if (sdk.golden) html += '<p>Золотой лоток активен</p>'
  else if (sdk.product) {
    html +=
      '<p class="small">Золотой лоток сразу откроет все восемь мест навсегда и уберёт предложение рекламы.</p>' +
      action('gold', 'Золотой лоток · <span id="price"></span>', 'violet')
    handlers.gold = cabinet.primary
  }
  if (import.meta.env.MODE === 'rustore-demo')
    html += demoPanel({ sdk, save, persist, show, shop, update, action, handlers })
  html += cabinet.html
  show(
    'Магазин',
    html +
      '<p class="small" role="status">' +
      (message || 'Покупка добавит один бонус') +
      '</p>' +
      action('back', homeOrigin ? 'Главное меню' : 'К игре'),
    { ...handlers, back: hide }
  )
  cabinet.fill()
}
async function external(fn) {
  pause('external', true)
  let result
  try {
    result = await fn()
  } catch {
    result = 'Действие отменено или недоступно'
  } finally {
    pause('external', false)
  }
  update()
  shop(result)
}

function toggleSound(event) {
  save.sound = !save.sound
  persist()
  update()
  soundGesture(event)
  play()
}
async function boot() {
  paintIcons()
  ;[sdk] = await Promise.all([connect(pause), decoded, document.fonts.ready])
  if (import.meta.env.MODE === 'rustore' || import.meta.env.MODE === 'rustore-demo') {
    sdk.identity = import.meta.env.MODE
    sdk.service = import.meta.env.MODE === 'rustore-demo' ? 'Демо без списаний' : 'Котосад офлайн'
    mobileControls({ pause, modal, settings, busy: () => busy || pauses.size > 0 })
  }
  ;({ state: save, persist, isCurrent, dispose } = storage(sdk))
  prepareGarden(save)
  if (import.meta.env.MODE === 'rustore-demo') syncDemo(sdk, save)
  draw = createBoard($('stage'), select, (mark, id) => {
    const messages = {
      vine: isExpansion(save.run.level)
        ? 'Сначала освободите цветки лозы'
        : 'Сначала соберите все плитки с цветками',
      lock: 'Нужна плитка с ключом',
      ice: 'Собирайте тройки, чтобы растопить лёд',
      soil: 'Снимите подсвеченных соседей',
      seal: 'Нужна капля №' + (cells[id].seal?.number ?? ''),
    }
    toast(messages[mark] || 'Сначала снимите плитки сверху')
    return blockers(save.run, cells, id, mark)
  })
  cells = layoutForRun(save.run)
  prize.onclick = takeSky
  $('sound').onclick = toggleSound
  $('music').onclick = (event) => {
    save.music = !save.sound || !save.music
    if (save.music) save.sound = true
    const stored = persist()
    update()
    soundGesture(event)
    toast((save.music ? 'Музыка включена' : 'Музыка выключена') + (stored ? '' : ' · только в этой вкладке'))
  }
  $('settings').onclick = () => {
    play()
    settings()
  }
  $('shop').onclick = () => {
    play()
    shop()
  }
  $('heading').onclick = () => {
    play()
    showGoals()
  }
  $('map').onclick = () => {
    play()
    map()
  }
  Object.keys(costs).forEach((k) => ($(k).onclick = () => use(k)))
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && homeOrigin && modal.open && !e.defaultPrevented) {
      e.preventDefault()
      if (!e.repeat && !busy && !pauses.size) modal.dispatchEvent(new Event('cancel', { cancelable: true }))
      return
    }
    // Не отдаём браузеру отмену окна в том же нажатии, которым его открыли.
    if (e.key === 'Escape' && e.repeat) e.preventDefault()
    if (modal.open || busy || e.repeat || pauses.size || e.defaultPrevented) return
    if (e.key === 'Escape') {
      e.preventDefault()
      settings()
    }
    if (e.key === 'm' || e.code === 'KeyM') toggleSound(e)
  })
  $('game').hidden = false
  $('loading').hidden = true
  pause('visibility', document.hidden)
  update(true)
  home()
  sdk.ready()
  pause('loading', false)
  focusHome()
  if (sdk.notice) shop(sdk.notice)
  else if (sdk.web && location.hash === '#store') {
    history.replaceState(null, '', location.pathname)
    shop('Проверьте статус покупки')
  }
}
boot().catch((error) => {
  console.error(error)
  $('loading').textContent = 'Не удалось загрузить сад. Обновите страницу.'
})
