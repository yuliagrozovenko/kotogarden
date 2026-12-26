import * as THREE from 'three'
import fruits from './art/fruit.webp'
import { fruitNames, blocked, blockers, remaining, traits } from './game.js'
import { icon } from './icons.js'

export const motionPreference = matchMedia('(prefers-reduced-motion: reduce)')
export const reduced = () => motionPreference.matches
const tileSize = 256
// Тон эмали и прожилки подбираются к силуэту плода, но не кодируют доступность.
const glaze = [
  '#ff8b89',
  '#c8a9eb',
  '#ffdf6e',
  '#eaa7a6',
  '#ffc069',
  '#cde584',
  '#a6c1ed',
  '#9ad9aa',
  '#efb47f',
  '#d2de92',
  '#cdaa9f',
  '#fbdb93',
]
const art = new Image()
art.src = fruits
export const decoded = art.decode()

export function fruitIcon(id) {
  return (
    '<span class="fruit" style="--x:' +
    ((id % 4) * 100) / 3 +
    '%;--y:' +
    Math.floor(id / 4) * 50 +
    '%"></span>'
  )
}

function paintFace(f) {
  const c = document.createElement('canvas')
  c.width = c.height = tileSize
  const p = c.getContext('2d', { willReadFrequently: true })
  const grad = p.createLinearGradient(0, 0, 45, 256)
  grad.addColorStop(0, '#fffef1')
  grad.addColorStop(0.6, '#fff4d6')
  grad.addColorStop(1, '#ffe3ab')
  p.fillStyle = grad
  p.fillRect(0, 0, 256, 256)
  const halo = p.createRadialGradient(111, 106, 16, 125, 131, 146)
  halo.addColorStop(0, glaze[f] + 'b8')
  halo.addColorStop(0.82, glaze[f] + '24')
  halo.addColorStop(1, glaze[f] + '00')
  p.fillStyle = halo
  p.fillRect(10, 10, 236, 236)
  p.strokeStyle = '#b87a423b'
  p.lineWidth = 2
  p.beginPath()
  p.roundRect(16, 14, 224, 222, 29)
  p.stroke()
  p.strokeStyle = '#fff9e0aa'
  p.lineWidth = 4
  p.beginPath()
  p.moveTo(32, 54)
  p.quadraticCurveTo(32, 34, 57, 32)
  p.moveTo(201, 216)
  p.quadraticCurveTo(224, 213, 225, 195)
  p.stroke()
  p.shadowColor = '#8d3f0860'
  p.shadowBlur = 10
  p.shadowOffsetY = 8
  p.drawImage(art, (f % 4) * 362, Math.floor(f / 4) * 362, 362, 362, 13, 9, 230, 230)
  return c
}

function paintLeaves() {
  const c = document.createElement('canvas')
  c.width = c.height = tileSize
  const p = c.getContext('2d', { willReadFrequently: true })
  p.fillStyle = '#cee895'
  p.fillRect(0, 0, tileSize, tileSize)
  const gradient = p.createLinearGradient(46, 45, 190, 205)
  gradient.addColorStop(0, '#e1ff52')
  gradient.addColorStop(1, '#58951b')
  p.fillStyle = gradient
  p.lineWidth = 7
  p.strokeStyle = '#356b22'
  p.beginPath()
  p.moveTo(196, 189)
  p.quadraticCurveTo(208, 45, 48, 42)
  p.quadraticCurveTo(50, 192, 196, 189)
  p.fill()
  p.stroke()
  p.beginPath()
  p.moveTo(85, 77)
  p.quadraticCurveTo(170, 134, 212, 214)
  p.stroke()
  return c
}

function paintShadow() {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const p = c.getContext('2d', { willReadFrequently: true })
  p.shadowColor = '#26110b'
  p.shadowBlur = 16
  p.fillStyle = '#321802'
  p.beginPath()
  p.roundRect(25, 25, 206, 206, 35)
  p.fill()
  return c
}

function texture(canvas) {
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  return map
}

// В ортографической проекции наклон грани к игроку сохраняет видимую толщину плитки.
function tileGeometry() {
  const shape = new THREE.Shape()
  const a = 0.431,
    b = 0.325
  shape.moveTo(-a, b)
  shape.quadraticCurveTo(-a, a, -b, a)
  shape.lineTo(b, a)
  shape.quadraticCurveTo(a, a, a, b)
  shape.lineTo(a, -b)
  shape.quadraticCurveTo(a, -a, b, -a)
  shape.lineTo(-b, -a)
  shape.quadraticCurveTo(-a, -a, -a, -b)
  shape.closePath()
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.078,
    bevelSize: 0.055,
    bevelThickness: 0.042,
    bevelSegments: 4,
    curveSegments: 6,
  })
  const { position: pos, uv, normal } = geometry.attributes
  const colors = []
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i)
    uv.setXY(i, pos.getX(i) / 0.88 + 0.5, pos.getY(i) / 0.88 + 0.5)
    pos.setY(i, pos.getY(i) + (z - 0.12) * 0.56)
    const normalY = normal.getY(i)
    const color = new THREE.Color(
      z < 0.001 ? '#ae551a' : z < 0.079 ? '#e79b47' : normalY < -0.35 ? '#ffcd79' : '#fff9de'
    )
    colors.push(color.r, color.g, color.b)
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  return geometry
}

const projection = (c) => [c.x, -c.y + (c.z - 1) * 0.055]
const W = 7.4,
  H = 5.6

function webGL(canvas, faces, context, restore) {
  const renderer = new THREE.WebGLRenderer({ canvas, context, antialias: true, alpha: true })
  const scene = new THREE.Scene()
  const camera = new THREE.OrthographicCamera(-W / 2, W / 2, H / 2, -H / 2, 0.01, 40)
  camera.position.z = 20
  const tile = tileGeometry()
  const shadow = new THREE.PlaneGeometry(1.23, 1.23)
  const shade = new THREE.MeshBasicMaterial({
    map: texture(paintShadow()),
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
  })
  const maps = faces.map(texture)
  const materials = [true, false].map((active) => {
    const color = active ? '#ffffff' : '#998e86'
    const side = new THREE.MeshBasicMaterial({ vertexColors: true, color })
    return maps.map((map) => [new THREE.MeshBasicMaterial({ map, color }), side])
  })
  const pool = []
  canvas.addEventListener('webglcontextrestored', () => restore(maps, shade.map, paintShadow))
  return (items) => {
    const width = Math.round(canvas.clientWidth * Math.min(devicePixelRatio, 2.5))
    const height = Math.round((width * H) / W)
    if (canvas.width !== width) renderer.setSize(width, height, false)
    for (const group of pool) if (group) group.visible = false
    for (const item of items) {
      const { id, f, open, c, scale, squash, rise } = item
      let g = pool[id]
      if (!g) {
        g = pool[id] = new THREE.Group()
        const floor = new THREE.Mesh(shadow, shade)
        floor.position.set(0.008, -0.092, -0.055)
        g.add(floor, new THREE.Mesh(tile, materials[0][f]))
        scene.add(g)
      }
      g.visible = true
      const [x, y] = projection(c)
      g.position.set(x, y + rise, c.z * 0.32 + rise)
      g.scale.set(scale * squash, scale, scale)
      g.children[1].material = materials[open ? 0 : 1][f]
    }
    renderer.render(scene, camera)
  }
}

// При недоступном WebGL меняется только отрисовка: раскладка, текстуры и управление те же.
function flat(canvas, faces) {
  const ctx = canvas.getContext('2d')
  return (items) => {
    const w = Math.round(canvas.clientWidth * Math.min(devicePixelRatio, 2.5))
    if (canvas.width !== w) {
      canvas.width = w
      canvas.height = Math.round((w * H) / W)
    }
    const s = w / W
    ctx.setTransform(s, 0, 0, s, w / 2, canvas.height / 2)
    ctx.clearRect(-W, -H, 2 * W, 2 * H)
    for (const item of items) {
      const [x, y] = projection(item.c)
      ctx.save()
      ctx.translate(x, -y - item.rise)
      ctx.scale(item.scale * item.squash, item.scale)
      ctx.beginPath()
      ctx.roundRect(-0.485, -0.39, 0.97, 0.97, 0.15)
      ctx.fillStyle = '#cc7927'
      ctx.shadowColor = '#39150299'
      ctx.shadowBlur = s * 0.08
      ctx.fill()
      ctx.shadowBlur = 0
      ctx.beginPath()
      ctx.roundRect(-0.485, -0.485, 0.97, 0.97, 0.15)
      ctx.clip()
      ctx.drawImage(faces[item.f], -0.485, -0.485, 0.97, 0.97)
      if (!item.open) {
        ctx.fillStyle = '#27180f77'
        ctx.fillRect(-0.5, -0.5, 1, 1)
      }
      ctx.restore()
    }
  }
}

// Состояние площадки меняется на нескольких плитках, а не на всём поле.
// Не инвалидируем доступное имя и фокус уже актуальных кнопок.
function tileAttribute(button, name, value) {
  if (button.getAttribute(name) === value) return
  if (value === null) button.removeAttribute(name)
  else button.setAttribute(name, value)
}

// A driver reset may invalidate offscreen canvases as well as WebGL.
// Keep the tile buttons and the current run alive, and repaint from the atlas.
function createBoardPainter(canvas, makeFaces, webGL, flat, refresh) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true })
  let fallback = null
  let draw

  function useCanvas() {
    if (fallback) return
    // A canvas with a WebGL context cannot also acquire a 2D context.
    const surface = gl ? canvas.cloneNode(false) : canvas
    surface.dataset.mode = 'canvas'
    draw = flat(surface, makeFaces())
    fallback = surface
    if (gl) canvas.replaceWith(surface)
    surface.addEventListener('contextrestored', () => {
      if (fallback !== surface) return
      draw = flat(surface, makeFaces())
      refresh()
    })
  }

  if (!gl) {
    useCanvas()
  } else {
    canvas.dataset.mode = 'webgl'
    const gpu = webGL(canvas, makeFaces(), gl, (maps, shadow, paintShadow) => {
      if (!fallback || gl.isContextLost()) return
      const faces = makeFaces()
      for (const [index, map] of maps.entries()) {
        map.image = faces[index]
        map.needsUpdate = true
      }
      shadow.image = paintShadow()
      shadow.needsUpdate = true
      fallback.replaceWith(canvas)
      fallback = null
      draw = gpu
      refresh()
    })
    draw = gpu
    canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault()
      useCanvas()
      refresh()
    })
    if (gl.isContextLost()) useCanvas()
  }
  return (items) => draw(items)
}

export function createBoard(stage, onPick, onBlocked) {
  const canvas = stage.querySelector('canvas')
  const targets = stage.querySelector('.targets')
  const makeFaces = () => [...fruitNames.map((_, f) => paintFace(f)), paintLeaves()]
  const draw = createBoardPainter(canvas, makeFaces, webGL, flat, refresh)
  let items = [],
    frame,
    hover = -1,
    clueTimer,
    clueButtons = []
  let cells = [],
    buttons = [],
    assists = new Map(),
    suggested = new Set()
  // Отмена и смена раскладки не оставляют прежнюю подсветку на закрытой плитке.
  // Храним саму анимацию, чтобы не зависеть от её выдачи в getAnimations().
  const reveals = new Map()
  function cancelReveal(button) {
    const animation = reveals.get(button)
    if (!animation) return
    reveals.delete(button)
    animation.cancel()
  }
  function cancelReveals() {
    for (const button of reveals.keys()) cancelReveal(button)
  }
  motionPreference.addEventListener('change', () => {
    if (reduced()) cancelReveals()
  })
  function render(now = performance.now()) {
    let next = false
    const still = reduced()
    for (const item of items) {
      const t = still ? 1 : Math.max(0, Math.min((now - item.at) / 240, 1))
      const a = 1 - t
      const focused = hover === item.id && item.open
      const pulse = item.reveal ? Math.sin(Math.PI * t) : 0
      const dealBounce = item.reveal ? 1 : 1 + 1.65 * a * a - 2.65 * a * a * a
      item.scale = (dealBounce + 0.045 * pulse) * (focused ? 1.045 : 1)
      item.squash = 1 - (item.reveal === 'leaf' ? 0.18 * pulse : 0)
      item.rise = (focused ? 0.068 : 0) + (item.reveal ? 0.09 * pulse : a * 0.3)
      if (t < 1) next = true
    }
    draw(items)
    frame = next ? requestAnimationFrame(render) : 0
  }
  function refresh() {
    if (!frame) frame = requestAnimationFrame(render)
  }
  new ResizeObserver(refresh).observe(stage)
  function clearClues() {
    clearTimeout(clueTimer)
    for (const button of clueButtons) button.classList.remove('clue')
    clueButtons = []
  }
  function showClues(ids) {
    clearClues()
    if (!ids?.length) return
    clueButtons = ids.map((id) => buttons[id])
    for (const button of clueButtons) button.classList.add('clue')
    clueTimer = setTimeout(clearClues, 1750)
  }
  function describe(id) {
    const button = buttons[id]
    const description = new Set(assists.get(id)?.descriptions)
    if (suggested.has(id)) description.add('Плитка из подсказки тройки')
    tileAttribute(button, 'aria-description', description.size ? [...description].join('. ') : null)
  }
  function markSuggestions(ids) {
    const changed = new Set([...suggested, ...ids])
    suggested = new Set(ids)
    for (const id of changed) {
      buttons[id].classList.toggle('suggested', suggested.has(id))
      describe(id)
    }
  }
  function buildTargets() {
    cancelReveals()
    suggested.clear()
    targets.replaceChildren()
    buttons = cells.map((c, id) => {
      const btn = document.createElement('button')
      const [x, y] = projection(c)
      btn.style.cssText =
        'left:' +
        (50 + (x / W) * 100) +
        '%;top:' +
        (50 - (y / H) * 100) +
        '%;width:' +
        98 / W +
        '%;height:' +
        98 / H +
        '%;z-index:' +
        c.z
      btn.onclick = () =>
        btn.getAttribute('aria-disabled') === 'true'
          ? showClues(onBlocked(btn.dataset.mark, id))
          : onPick(id, btn.getBoundingClientRect())
      btn.onfocus = () => {
        if (btn.matches(':focus-visible')) showClues(assists.get(id)?.tiles)
      }
      btn.onpointerenter = (e) => {
        if (e.pointerType === 'mouse') {
          hover = id
          refresh()
        }
      }
      btn.onpointerleave = () => {
        if (hover === id) {
          hover = -1
          refresh()
        }
      }
      targets.append(btn)
      return btn
    })
  }
  function paint(run, positions, animate = false) {
    clearClues()
    const prior = new Map(cells === positions ? items.map((item) => [item.id, item]) : [])
    if (cells !== positions) {
      cells = positions
      hover = -1
      buildTargets()
    }
    items = []
    const now = performance.now()
    const found = cells.length / 3 - remaining(run)
    const leaves = traits(run.level).leaves
    const obstructions = cells.map((_, id) => blocked(run, cells, id, found))
    assists = new Map()
    for (const [id, obstruction] of obstructions.entries()) {
      if (obstruction !== 'soil' && obstruction !== 'seal') continue
      const summary =
        obstruction === 'soil' ? 'Один из соседей грядки' : 'Открывает печать №' + cells[id].seal.number
      for (const need of blockers(run, cells, id, obstruction)) {
        if (obstructions[need]) continue
        if (!assists.has(need)) assists.set(need, { tiles: [], descriptions: new Set() })
        const cue = assists.get(need)
        cue.tiles.push(id)
        cue.descriptions.add(summary)
      }
    }
    cells.forEach((c, id) => {
      const f = run.board[id],
        btn = buttons[id]
      if (btn.hidden !== f < 0) btn.hidden = f < 0
      const obstruction = obstructions[id]
      const open = !obstruction
      if (!open) cancelReveal(btn)
      if (f < 0) return
      const mark =
        obstruction === 'covered'
          ? leaves
            ? 'leaves'
            : ''
          : obstruction || (!run.mixes && (c.key ? 'key' : c.sealKey ? 'drop' : '')) || ''
      const seal = mark === 'seal' ? c.seal.number : mark === 'drop' ? c.sealKey : 0
      btn.classList.toggle('bud', !!(open && c.bud && !run.mixes))
      const previous = btn.dataset.mark
      const earlier = prior.get(id)
      if (previous !== mark) {
        btn.dataset.mark = mark
        btn.innerHTML =
          mark === 'vine'
            ? '<i class="ivy">❧</i>'
            : seal
              ? '<i class="sigil">' + icon(mark) + '<b>' + seal + '</b></i>'
              : mark && mark !== 'leaves'
                ? '<i>' + icon(mark) + '</i>'
                : ''
        if (earlier && !earlier.open && open && !animate && !reduced()) {
          cancelReveal(btn)
          const animation = btn.animate(
            [
              {
                background:
                  previous === 'ice'
                    ? '#b7f5ff'
                    : previous === 'vine' || previous === 'soil'
                      ? '#dbea82'
                      : '#fffcba',
                opacity: 0.82,
              },
              { background: 'transparent', opacity: 0 },
            ],
            { duration: 280 }
          )
          reveals.set(btn, animation)
          const remove = () => {
            if (reveals.get(btn) === animation) reveals.delete(btn)
          }
          animation.addEventListener('finish', remove, { once: true })
          animation.addEventListener('cancel', remove, { once: true })
        }
      }
      const prefix = {
        vine: 'Лоза · ',
        ice: 'Лёд · ',
        lock: 'Замок · ',
        key: 'Ключ · ',
        soil: 'Грядка · ',
        seal: 'Печать №' + seal + ' · ',
        drop: 'Капля №' + seal + ' · ',
      }
      tileAttribute(
        btn,
        'aria-label',
        mark === 'leaves'
          ? 'Под листьями'
          : (prefix[mark] || (open && c.bud && !run.mixes ? 'Цветок · ' : '')) + fruitNames[f]
      )
      tileAttribute(btn, 'aria-disabled', String(!open))
      tileAttribute(btn, 'tabindex', open ? '0' : '-1')
      if (!open) suggested.delete(id)
      btn.classList.toggle('suggested', suggested.has(id))
      describe(id)
      const reveal = earlier && !earlier.open && open && !animate
      items.push({
        id,
        c,
        f: mark === 'leaves' ? fruitNames.length : f,
        open,
        at: animate ? now + (c.y + 2) * 26 + c.z * 30 : reveal ? now : (earlier?.at ?? 0),
        reveal: reveal ? (previous === 'leaves' ? 'leaf' : 'open') : animate ? '' : earlier?.reveal,
      })
    })
    cancelAnimationFrame(frame)
    render()
  }
  paint.suggest = (ids) => {
    markSuggestions(ids.filter((id) => buttons[id]?.tabIndex === 0 && !buttons[id].hidden))
    const [first] = suggested
    if (first !== undefined) buttons[first].focus({ preventScroll: true })
  }
  paint.advanceSuggestion = (id) => {
    if (suggested.size) markSuggestions(suggested.has(id) ? [...suggested].filter((i) => i !== id) : [])
  }
  return paint
}
