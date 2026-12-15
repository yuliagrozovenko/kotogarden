import artwork from './art/glade.svg?raw'
import { alternateLook, canPlace, chapterBouquets, chapterLast, decorations, gardens } from './game.js'

const views = { l: '38 38 64 122', f: '243 54 88 104', b: '113 85 134 85' }
const names = Object.keys(decorations)
const lookNames = {
  l: ['Янтарный', 'Лунный'],
  f: ['Медовая', 'Лесная'],
  b: ['Деревянная', 'Сиреневая'],
}
const spriteId = (id, alternate) => '#sg-' + id + (alternate ? '-alt' : '')
const artIcon = (id, alternate = false) =>
  '<svg aria-hidden="true" focusable="false" viewBox="' +
  views[id] +
  '" stroke-linecap="round" stroke-linejoin="round"><use href="' +
  spriteId(id, alternate) +
  '"/></svg>'
const petals = ['#ff89a1', '#fffce5', '#ffc746', '#f093d3']

// Две клумбы, по одному цветку на главу, вплоть до короткой 34-й.
function flower(i) {
  const pos = Math.floor(i / 2)
  const x = pos < 6 ? 108 - pos * 19 : pos < 11 ? 89 - (pos - 6) * 19 : 99 - (pos - 11) * 17
  const y = pos < 6 ? 196 - pos * 4 : pos < 11 ? 176 - (pos - 6) * 4 : 198 - (pos - 11) * 2
  return (
    '<use href="#sg-flower" x="' +
    (i % 2 ? 360 - x : x) +
    '" y="' +
    y +
    '" color="' +
    petals[(i + pos) % petals.length] +
    '"/>'
  )
}

function clearingArt(count) {
  return artwork.replace(
    '<g class="glade-flowers"/>',
    '<g class="glade-flowers">' + Array.from({ length: count }, (_, i) => flower(i)).join('') + '</g>'
  )
}

export function gladePanel(save) {
  return (
    '<p class="glade-count">Букеты глав · ' +
    chapterBouquets(save) +
    ' из ' +
    gardens.length +
    '</p>' +
    clearingArt(chapterBouquets(save)) +
    '<p class="glade-note" role="status"></p><div class="glade-options">' +
    names
      .map(
        (id) =>
          '<button data-act="place-' +
          id +
          '">' +
          artIcon(id, alternateLook(save, id)) +
          decorations[id] +
          '</button>'
      )
      .join('') +
    '</div>'
  )
}

function paintScene(root, save, preview, alternate = false) {
  const placed = save.glade ?? ''
  const scene = root.querySelector('.glade-scene')
  const visible = (id) => id === preview || placed.includes(id)
  const isAlt = (id) => (id === preview ? alternate : alternateLook(save, id))
  scene.classList.toggle('seated', visible('b'))
  scene.setAttribute(
    'aria-label',
    [
      preview && 'Примерка: ' + decorations[preview] + ' · ' + lookNames[preview][Number(alternate)],
      visible('b') ? 'Кот на скамейке' : 'Кот на траве',
      visible('l') && 'горит фонарь',
      visible('f') && 'у кормушки птица',
    ]
      .filter(Boolean)
      .join(', ')
  )
  // Предмет появляется сразу, но примерка не меняет ни профиль, ни количество букетов.
  for (const id of names) {
    const object = scene.querySelector('.glade-' + id)
    object.toggleAttribute('hidden', !visible(id))
    object.querySelector('use').setAttribute('href', spriteId(id, isAlt(id)))
  }
  scene.querySelector('.glade-light').setAttribute('fill', isAlt('l') ? 'url(#sg-moon)' : 'url(#sg-light)')
}

export function paintGlade(root, save, locked) {
  const placed = save.glade ?? ''
  const count = chapterBouquets(save)
  paintScene(root, save)
  for (const id of names) {
    const button = root.querySelector('[data-act="place-' + id + '"]')
    const installed = placed.includes(id)
    button.classList.toggle('installed', installed)
    button.setAttribute('aria-label', decorations[id] + (installed ? ' · на поляне' : ' · поставить'))
    button.disabled = !installed && (locked || !canPlace(save, id))
  }
  root.querySelector('.glade-note').textContent = locked
    ? 'Сохранение недоступно. Попробуйте позже.'
    : placed.length === names.length
      ? count === gardens.length
        ? 'Поляна собрана. Все цветы распустились!'
        : 'Всё на месте! За каждую новую главу расцветёт цветок.'
      : count > placed.length
        ? 'Выберите украшение для поляны. Свободных мест: ' +
          (Math.min(count, names.length) - placed.length) +
          '.'
        : 'Пройдите уровень ' +
          chapterLast(count) +
          ', чтобы выбрать ' +
          (count ? 'ещё одно украшение.' : 'первое украшение.')
}

export function fittingPanel(save, actions) {
  return (
    '<div class="fitting"><div class="fitting-art">' +
    clearingArt(chapterBouquets(save)) +
    '<span aria-hidden="true" class="fitting-tag">Только примерка</span></div>' +
    '<div class="fitting-controls"><div class="fitting-objects" role="group" aria-label="Какой предмет примерить">' +
    names.map((id) => '<button data-act="fit-' + id + '">' + decorations[id] + '</button>').join('') +
    '</div><div class="fitting-looks" role="group" aria-label="Варианты оформления">' +
    [0, 1]
      .map(
        (n) =>
          '<button data-act="look-' +
          n +
          '">' +
          artIcon('l', !!n) +
          '<span class="look-name"></span><span class="look-saved" hidden>Сохранён</span></button>'
      )
      .join('') +
    '</div><p class="fitting-note" role="status"></p><div class="glade-footer">' +
    actions +
    '</div></div></div>'
  )
}

export function paintFitting(root, save, id, alternate, locked, message = '') {
  const owns = !!save.glade?.includes(id)
  const current = alternateLook(save, id)
  paintScene(root, save, id, alternate)
  const changed = current !== alternate
  for (const key of names)
    root.querySelector('[data-act="fit-' + key + '"]').setAttribute('aria-pressed', key === id)
  for (const alt of [false, true]) {
    const button = root.querySelector('[data-act="look-' + Number(alt) + '"]')
    const title = lookNames[id][Number(alt)]
    const saved = owns && current === alt
    button.setAttribute('aria-pressed', alt === alternate)
    button.setAttribute('aria-label', title + (saved ? ' · сохранённый стиль' : ''))
    button.querySelector('svg').setAttribute('viewBox', views[id])
    button.querySelector('use').setAttribute('href', spriteId(id, alt))
    button.querySelector('.look-name').textContent = title
    button.querySelector('.look-saved').hidden = !saved
  }
  root.querySelector('[data-act="save-look"]').disabled = !owns || !changed || locked
  root.querySelector('.fitting-note').textContent =
    message ||
    (!owns
      ? 'Примерять можно сразу. Сохранить стиль можно после установки предмета.'
      : locked
        ? 'Сохранение недоступно. Стиль на поляне не изменится.'
        : changed
          ? 'Новый вид не сохранён. Чтобы оставить его, нажмите «Сохранить».'
          : 'Это сохранённый вид. Сравните с другим вариантом.')
}

export function playGlade(root, id) {
  const scene = root.querySelector('.glade-scene')
  // Повторное нажатие переигрывает эффект без накопления анимаций.
  const sprite = scene.querySelector({ l: '.glade-light', f: '.glade-bird', b: '.glade-cat' }[id])
  for (const animation of sprite.getAnimations()) animation.cancel()
  if (id === 'l') {
    sprite.animate(
      [
        { opacity: 0.1, transform: 'scale(.32)' },
        { opacity: 1, transform: 'scale(1.34)' },
        { opacity: 0.6, transform: 'scale(.86)' },
        { opacity: 1, transform: 'scale(1)' },
      ],
      { duration: 950, easing: 'ease-out' }
    )
  } else if (id === 'f') {
    sprite.animate(
      [
        { transform: 'translate(55px,-52px) rotate(-18deg)' },
        { transform: 'translate(16px,-29px) rotate(12deg)' },
        { transform: 'translate(-3px,1px)' },
        { transform: 'translate(0,-5px)' },
        { transform: 'none' },
      ],
      { duration: 820, easing: 'ease-out' }
    )
  } else {
    sprite.animate(
      [
        { transform: 'translateY(19px)' },
        { transform: 'translateY(-21px) rotate(-5deg)' },
        { transform: 'scale(1.1,.88)' },
        { transform: 'none' },
      ],
      { duration: 690, easing: 'ease-out' }
    )
  }
}
