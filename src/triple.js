import { fruitIcon } from './board.js'
import { icon } from './icons.js'
import { particle } from './fruit-motion.js'

const tones = [
  '#ed415a',
  '#a06aee',
  '#ffcf16',
  '#e12850',
  '#ff8834',
  '#f45135',
  '#6381fe',
  '#5fc84b',
  '#ff9129',
  '#b5d53e',
  '#ea7042',
  '#eeb132',
]
const kitten =
  '<svg viewBox="0 0 100 100" fill="none" stroke="#733714" stroke-width="4" stroke-linejoin="round" stroke-linecap="round">' +
  '<path d="M15 40 Q5 4 16 9 L39 23 Q50 20 61 23 L84 9 Q95 4 85 40 C108 92 -8 92 15 40Z" fill="#ffa633"/>' +
  '<path d="M20 33L17 17L32 27 M80 33L83 17L68 27" fill="#ff958a" stroke="none"/>' +
  '<path d="M45 25L50 38L55 25 M34 27L40 35L40 25 M66 27L60 35L60 25" stroke="none" fill="#db6518"/>' +
  '<ellipse cx="50" cy="62" rx="27" ry="16" fill="#fff2d6" stroke="none"/>' +
  '<path d="M23 47 Q29 37 36 47 M64 47 Q71 37 77 47 M41 60 Q46 66 50 59 Q54 66 59 60 M47 54H53L50 57Z"/>' +
  '<path d="M22 54H31 M69 54H78" stroke="#ff7867" stroke-width="6"/>' +
  '<path d="M18 59L4 56 M18 64L6 68 M82 59L96 56 M82 64L94 68" stroke-width="3"/>' +
  '<g fill="#fff4dc"><ellipse cx="27" cy="76" rx="12" ry="11"/><ellipse cx="73" cy="76" rx="12" ry="11"/></g></svg>'

// Снимки трёх ячеек живут в слое эффектов. Сам лоток сразу готов к следующему ходу.
export function celebrateTriple(layer, tray, fruit, end, delay) {
  const middle = tray.children[end - 1].getBoundingClientRect()
  const size = middle.width
  const group = document.createElement('div')
  group.className = 'harvest-pop'
  group.dataset.fruit = fruit
  group.style.cssText =
    'font-size:' +
    size +
    'px;left:' +
    (middle.x + size / 2) +
    'px;top:' +
    (middle.y + size / 2) +
    'px;--fruit:' +
    tones[fruit]
  layer.append(group)
  const recycle = () => group.remove()
  function part(className, html, frames, duration, wait = 0) {
    const item = document.createElement('i')
    item.className = className
    item.innerHTML = html
    group.append(item)
    const animation = item.animate(frames, { duration, delay: wait, fill: 'both', easing: 'ease-out' })
    animation.oncancel = recycle
    return animation
  }
  for (let i = -1; i <= 1; i++) {
    const source = tray.children[end - 1 + i].getBoundingClientRect()
    const x = source.x - middle.x
    const hold = delay / (delay + 355)
    const start = { transform: `translateX(${x}px)`, opacity: i === 1 && delay ? 0 : 1 }
    part(
      'triple-tile',
      fruitIcon(fruit),
      [
        start,
        { ...start, offset: hold },
        { offset: hold + 0.04, opacity: 1 },
        {
          offset: hold + (1 - hold) * 0.52,
          transform: `translate(${x * 1.13}px, ${i ? -0.95 : -1.4}em) rotate(${i * 17}deg) scale(1.06)`,
        },
        { transform: `translate(0,-.94em) rotateY(${i * 85}deg) scale(.22)`, opacity: 0 },
      ],
      delay + 355
    )
  }
  const burst = delay + 265
  part(
    'triple-halo',
    '',
    [
      { transform: 'translateY(-1em) scale(.35)', opacity: 1 },
      { transform: 'translateY(-1em) scale(2.8)', opacity: 0 },
    ],
    360,
    burst
  )
  for (let i = 0; i < 10; i++) {
    const angle = ((i + fruit / 12) * Math.PI) / 5
    const spiral = [1, 2, 5, 9].includes(fruit)
    const fountain = [4, 7, 8, 11].includes(fruit)
    const radius = i % 2 ? 1.45 : 1.92
    const x = fountain ? (i - 4.5) * 0.44 : Math.cos(angle) * radius
    const y = fountain ? -2.9 + Math.abs(x) * 0.67 : Math.sin(angle) * 1.1 - 1.25
    const mx = spiral ? Math.cos(angle - 0.87) * radius * 0.85 : x * 0.79
    const my = spiral ? Math.sin(angle - 0.87) * 1.12 - 1.25 : y
    const spin = spiral ? 128 : ((i % 3) - 1) * 30
    part(
      'triple-petal',
      i % 2 ? icon('star') : particle(fruit),
      [
        { transform: 'translate(0,-1em) scale(.12)', opacity: 0 },
        {
          offset: 0.5,
          transform: `translate(${mx}em,${my}em) rotate(${spin * 0.26}deg) scale(${i % 2 ? 0.38 : 0.56})`,
          opacity: 1,
        },
        {
          transform: `translate(${x}em,${y + (fountain ? 0.8 : -0.25)}em) rotate(${spin}deg) scale(.28)`,
          opacity: 0,
        },
      ],
      420,
      burst
    )
  }
  const faceDuration = 475
  const face = part(
    'triple-cat',
    kitten,
    [
      { transform: 'translateY(-.8em) scale(.1)', opacity: 0 },
      { offset: 0.34, transform: 'translateY(-1.34em) scale(1.48) rotate(-8deg)', opacity: 1 },
      { offset: 0.74, transform: 'translateY(-1.18em) scale(1.21) rotate(7deg)', opacity: 1 },
      { transform: 'translateY(-1.6em) scale(.63)', opacity: 0 },
    ],
    faceDuration,
    burst
  )
  face.onfinish = recycle
  return faceDuration + burst
}
