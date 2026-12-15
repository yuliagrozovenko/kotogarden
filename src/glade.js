import artwork from './art/glade.svg?raw'
import { canPlace, chapterBouquets, chapterLast, decorations, gardens } from './game.js'

const views = { l: '38 38 64 122', f: '243 54 88 104', b: '113 85 134 85' }
const names = Object.keys(decorations)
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

export function gladePanel(save) {
  const count = chapterBouquets(save)
  return (
    '<p class="glade-count">Букеты глав · ' +
    count +
    ' из ' +
    gardens.length +
    '</p>' +
    artwork.replace(
      '<g class="glade-flowers"/>',
      '<g class="glade-flowers">' + Array.from({ length: count }, (_, i) => flower(i)).join('') + '</g>'
    ) +
    '<p class="glade-note" role="status"></p><div class="glade-options">' +
    names
      .map(
        (id) =>
          '<button data-act="place-' +
          id +
          '"><svg aria-hidden="true" viewBox="' +
          views[id] +
          '" stroke-linecap="round" stroke-linejoin="round"><use href="#sg-' +
          id +
          '"/></svg>' +
          decorations[id] +
          '</button>'
      )
      .join('') +
    '</div>'
  )
}

export function paintGlade(root, save, locked) {
  const placed = save.glade ?? ''
  const count = chapterBouquets(save)
  const scene = root.querySelector('.glade-scene')
  scene.setAttribute(
    'aria-label',
    [
      placed.includes('b') ? 'Кот на скамейке' : 'Кот на траве',
      placed.includes('l') && 'горит фонарь',
      placed.includes('f') && 'у кормушки птица',
    ]
      .filter(Boolean)
      .join(', ')
  )
  scene.classList.toggle('seated', placed.includes('b'))
  for (const id of names) {
    const button = root.querySelector('[data-act="place-' + id + '"]')
    const installed = placed.includes(id)
    scene.querySelector('.glade-' + id).toggleAttribute('hidden', !installed)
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
