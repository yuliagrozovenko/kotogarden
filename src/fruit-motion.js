// Опорные точки полёта — доля пути, смещение в ширинах плитки,
// подъём, поворот, масштаб по X и (для пружинящих плодов) по Y.
const flights = [
  // Клубника подпрыгивает, виноград виляет, лимон делает оборот.
  [330, [0.04, 0, 0.27, -10, 1.18, 0.95], [0.28, 0.08, 0.84, 13, 0.97, 1.24], [0.76, 0, 0.3, 5, 0.96]],
  [365, [0.15, -0.56, 0.38, -23, 1.1], [0.41, 0.45, 0.24, 20, 1.04], [0.7, -0.24, 0.2, -11, 0.97]],
  [360, [0.16, 0.26, 0.6, 85, 1.13], [0.47, 0.3, 0.82, 197, 1.17], [0.8, 0.14, 0.43, 300, 0.94]],
  // Вишня качается парой, морковь летит стрелой, яблоко кувыркается.
  [365, [0.04, 0.58, 0.3, -31, 1.13], [0.34, 0.68, 0.33, 22, 1.06], [0.75, 0.3, 0.22, -12, 0.98]],
  [285, [0.02, -0.11, 0.25, -36, 1.05], [0.28, 0, 0.5, -42, 0.78, 1.34], [0.92, 0, 0, -24, 0.86, 1.22]],
  [370, [0.19, -0.28, 0.23, -65, 1.03], [0.54, -0.53, 0.28, -166, 1.04], [0.87, -0.22, 0.1, -284, 0.99]],
  // Черника пружинит, арбуз скользит по дуге, тыква тяжело приземляется.
  [375, [0.08, 0, 0.88, 22, 1.16], [0.52, 0, -0.14, 5, 1.15, 0.76], [0.67, 0, 0.52, -18, 0.92, 1.14]],
  [395, [0.09, 0.38, 0.17, 13, 1.05], [0.32, 0.79, 0.2, 25, 1.14], [0.6, 0.73, 0.11, 12, 1.07]],
  [360, [0.01, 0, -0.08, 0, 1.26, 0.77], [0.23, 0, 0.68, -9, 1.09], [0.89, 0, 0.14, 8, 0.92, 1.19]],
  // Груша идёт по спирали, гриб расправляет шляпку, кукуруза трещит.
  [395, [0.04, -0.54, 0.46, 28, 1.12], [0.38, -0.67, 0.62, 15, 0.9], [0.55, 0.42, 0.46, -27, 1.08]],
  [355, [0.05, 0, 0.05, 0, 0.7, 1.28], [0.25, 0, 0.65, -4, 1.38, 0.92], [0.71, 0, 0.38, 6, 1.04]],
  [
    325,
    [0.03, 0.17, 0.33, 26, 1.04],
    [0.14, -0.24, 0.44, -30, 1.17],
    [0.42, 0.18, 0.34, 22, 1.05],
    [0.79, -0.11, 0.2, -12, 0.97],
  ],
]

// У каждого плода свой силуэт и цвет частиц. Они видны и на первом ходе,
// и в большом веере вокруг котёнка при совпадении.
const shapes = [
  ['#ff386a', 'M16 28C-13 10 8 -4 16 9C24 -4 45 10 16 28Z'],
  ['#b861ff', 'M4 16a12 12 0 1 0 24 0a12 12 0 1 0 -24 0 M10 13Q12 9 15 9'],
  ['#ffd000', 'M17 2L4 18H14L10 30L29 12H19L24 2Z'],
  ['#f11748', 'M11 6L27 2V20A5 5 0 1 1 23 16V10L15 12V24A5 5 0 1 1 11 20Z'],
  ['#ff7721', 'M2 19L14 4L29 19L23 26L14 17L7 26Z'],
  ['#76d626', 'M4 27Q-2 5 29 3Q30 26 4 27L19 12Z'],
  ['#708bff', 'M16 1Q18 14 31 16Q18 18 16 31Q14 18 1 16Q14 14 16 1Z'],
  ['#28dcbd', 'M16 2C9 12 -2 27 16 29C34 27 23 12 16 2 M10 20L12 24'],
  ['#ff8b16', 'M16 2L20 9L29 8L25 17L30 23L21 24L16 31L10 24L2 23L7 16L3 8L12 9Z'],
  ['#caed36', 'M16 2A14 14 0 1 0 16 30A14 14 0 1 0 16 2M16 10A6 6 0 1 0 16 22A6 6 0 1 0 16 10'],
  ['#ff7055', 'M13 18H4C0 1 30 -5 29 18H19L22 28H10Z M11 11L12 10 M20 9L21 10'],
  ['#ffd75f', 'M4 13Q4 2 13 6Q23 -2 25 10Q35 16 26 21Q23 32 14 26Q3 31 6 21Q-1 18 4 13Z'],
]

export function particle(fruit) {
  const [color, path] = shapes[fruit]
  return `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="${path}" fill="${color}" fill-rule="evenodd" stroke="#fffbe6" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/></svg>`
}

export function trajectory(fruit, rect, box) {
  const [duration, ...points] = flights[fruit]
  const size = rect.width
  const scale = box.width / size
  const dx = box.x - rect.x + (box.width - size) / 2
  const dy = box.y - rect.y + (box.height - rect.height) / 2
  const turn = fruit === 2 ? 360 : fruit === 5 ? -360 : 0
  const frames = [[0, 0, 0, 0, 1], ...points, [1, 0, 0, turn, scale]].map(
    ([t, side, up, angle, w, h = w]) => ({
      transform: `translate(${dx * t + size * side}px,${dy * t - size * up}px) rotate(${angle}deg) scale(${w},${h})`,
    })
  )
  return { duration, frames }
}

export function scatter(layer, rect, fruit) {
  const group = document.createElement('div')
  group.className = 'fruit-dust'
  group.dataset.fruit = fruit
  group.style.cssText = `left:${rect.x + rect.width / 2}px;top:${rect.y + rect.height / 2}px;font-size:${rect.width}px`
  group.innerHTML = ('<i>' + particle(fruit) + '</i>').repeat(4)
  layer.append(group)
  const remove = () => group.remove()
  for (const [i, item] of Array.from(group.children).entries()) {
    const side = i % 2 ? 1 : -1
    const x = side * (i < 2 ? 0.94 : 0.53)
    const y = i < 2 ? -0.36 : -1.04
    const angle = side * (fruit === 3 || fruit === 10 ? 12 : 38)
    const anim = item.animate(
      [
        { transform: 'scale(.12)', opacity: 0 },
        { transform: `translate(${x}em,${y}em) rotate(${angle}deg) scale(.42)`, opacity: 1, offset: 0.42 },
        {
          transform: `translate(${x * 1.26}em,${y - 0.34}em) rotate(${angle * 1.45}deg) scale(.18)`,
          opacity: 0,
        },
      ],
      { duration: 430, delay: i * 26, fill: 'both', easing: 'ease-out' }
    )
    anim.oncancel = remove
    if (i === 3) anim.onfinish = remove
  }
}
