import { reduced } from './board.js'
import { icon } from './icons.js'
import { burrOn, falling } from './sky.js'
import './sky.css'

const face =
  '<g fill="#69270b"><ellipse cx="24" cy="32" rx="2.3" ry="3.3"/><ellipse cx="40" cy="32" rx="2.3" ry="3.3"/><path d="M28 37q4 6 8 0" fill="none" stroke="#69270b" stroke-width="2.3"/></g><path d="M18 37h4m20 0h4" stroke="#ff8562" stroke-width="3"/>'
const shape = {
  star:
    '<path fill="#ffad09" stroke="#a74508" stroke-width="3" d="M28 5q4-6 8 0l7 13 15 3q6 1 2 7L49 39l2 15q0 6-6 3l-13-7-13 7q-6 3-6-3l2-15L4 28q-4-6 2-7l15-3Z"/><path fill="#ffe545" d="M32 6l10 15 16 3-12 12 2 14-16-6-16 6 2-14L6 24l17-3Z"/><path d="M12 25l12-2 7-12" fill="none" stroke="#fff9b2" stroke-width="4"/>' +
    face,
  bloom:
    Array.from(
      { length: 8 },
      (_, i) =>
        '<g transform="rotate(' +
        i * 45 +
        ' 32 32)"><ellipse cx="32" cy="15" rx="10" ry="14" fill="' +
        (i % 2 ? '#ff6474' : '#ff93ca') +
        '" stroke="#b82d57" stroke-width="2.4"/><path d="M26 12q1-6 6-6" fill="none" stroke="#ffdcdd" stroke-width="3"/></g>'
    ).join('') +
    '<circle cx="32" cy="32" r="16" fill="#ffdc45" stroke="#c45413" stroke-width="2"/>' +
    face,
  burr: '<path d="M5 27l9-3-6-12 15 3 4-12 8 9 12-7 1 13 13 1-6 11 8 9-13 3 2 14-12-5-6 10-8-9-15 6 3-13-12-3 8-9Z" fill="#733796" stroke="#48185b" stroke-width="3"/><ellipse cx="32" cy="32" rx="21" ry="19" fill="#ac53c9"/><path d="M18 23q5-8 15-7" stroke="#e581ff" stroke-width="4" fill="none"/><path d="M17 29l12 3q-7 15-12-3m30 0-12 3q7 15 12-3" fill="#fff1a3"/><path d="M27 44q4-6 10 0" stroke="#3e115f" stroke-width="3" fill="none"/>',
}
const art = (kind) =>
  kind === 'clock'
    ? icon('clock')
    : '<svg aria-hidden="true" viewBox="0 0 64 64" stroke-linejoin="round" stroke-linecap="round">' +
      shape[kind] +
      '</svg>'
const prizes = {
  star: ['+5', 'Поймать звезду. Пять монет за первую победу'],
  bloom: ['Салют', 'Запустить цветочный салют и подсветить плоды'],
  clock: ['+8 с', 'Поймать часы. Вернуть до восьми секунд'],
}
const tints = { star: '#ffd037', bloom: '#ff759c', clock: '#52dfff', burr: '#c976ff' }

export function skyDisplay(button, field, layer) {
  let covered, run
  const restore = () => {
    if (!covered) return
    covered.querySelector('.sky-burr')?.remove()
    covered.removeAttribute('data-burr')
    covered = undefined
  }
  function render(r, cells) {
    const fresh = run !== r
    run = r
    const kind = falling(r)
    const id = burrOn(r, cells)
    const target = field.children[id]
    if (covered !== target || fresh) restore()
    if (target) {
      if (!target.querySelector('.sky-burr')) {
        const plant = document.createElement('span')
        plant.className = 'sky-burr'
        plant.innerHTML = art('burr')
        target.append(plant)
        target.dataset.burr = 'true'
        covered = target
      }
      target.setAttribute(
        'aria-label',
        'Снять репейник · ' + target.getAttribute('aria-label').replace(/^Снять репейник · /, '')
      )
    }
    button.hidden = !kind
    if (!kind) {
      button.replaceChildren()
      delete button.dataset.drop
    } else if (fresh || button.dataset.drop !== kind) {
      const [caption, label] = prizes[kind]
      button.dataset.drop = kind
      button.setAttribute('aria-label', label)
      button.style.setProperty('--tint', tints[kind])
      button.innerHTML = '<span class="sky-orb">' + art(kind) + '<b>' + caption + '</b></span>'
    }
  }

  function burst(kind, rect) {
    if (reduced()) return
    const fireworks = kind === 'bloom'
    const size = Math.max(38, Math.min(80, rect.width))
    const group = document.createElement('div')
    group.className = 'sky-burst'
    group.style.cssText =
      'left:' +
      (rect.x + rect.width / 2) +
      'px;top:' +
      (rect.y + rect.height / 2) +
      'px;font-size:' +
      size +
      'px;--tint:' +
      tints[kind]
    layer.append(group)
    const ring = document.createElement('span')
    group.append(ring)
    const halo = ring.animate(
      [
        { transform: 'scale(.35)', opacity: 1 },
        { transform: 'scale(2.2)', opacity: 0 },
      ],
      { duration: 400, easing: 'ease-out', fill: 'forwards' }
    )
    const remove = () => group.remove()
    halo.oncancel = remove
    const count = fireworks ? 26 : 14
    for (let i = 0; i < count; i++) {
      const a = (i * Math.PI * 2) / count
      const far = i % 2 === 0
      const radius = (far ? 1.65 : 1.02) * (fireworks ? 1.54 : 1)
      const x = radius * Math.cos(a),
        y = radius * Math.sin(a)
      const part = document.createElement('i')
      part.innerHTML = far ? icon('star') : ''
      part.style.color = fireworks
        ? ['#fff16b', '#ff6f9b', '#8beff9', '#ffc467', '#ff94ed'][i % 5]
        : tints[kind]
      group.append(part)
      const anim = part.animate(
        [
          { transform: 'scale(.12)', opacity: 0 },
          {
            transform:
              'translate(' + x * 0.73 + 'em,' + (y * 0.75 - 0.34) + 'em) rotate(' + i * 53 + 'deg) scale(1)',
            opacity: 1,
            offset: 0.37,
          },
          {
            transform:
              'translate(' + x + 'em,' + (y + 0.95) + 'em) rotate(' + (i * 53 + 164) + 'deg) scale(.32)',
            opacity: 0,
          },
        ],
        { duration: fireworks ? 780 : 540, delay: i * 5, fill: 'both', easing: 'ease-out' }
      )
      if (i === count - 1) anim.onfinish = remove
      anim.oncancel = remove
    }
  }
  return { render, burst }
}
