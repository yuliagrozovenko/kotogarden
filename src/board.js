import * as THREE from 'three'
import fruits from './art/fruit.webp'
import { fruitNames, blocked, remaining, traits } from './game.js'
import { icon } from './icons.js'

export const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const tileSize = 256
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
  const p = c.getContext('2d')
  const grad = p.createLinearGradient(0, 0, 45, 256)
  grad.addColorStop(0, '#fffef1')
  grad.addColorStop(0.6, '#fff4d6')
  grad.addColorStop(1, '#ffe3ab')
  p.fillStyle = grad
  p.fillRect(0, 0, 256, 256)
  p.shadowColor = '#8d3f0860'
  p.shadowBlur = 10
  p.shadowOffsetY = 8
  p.drawImage(art, (f % 4) * 362, Math.floor(f / 4) * 362, 362, 362, 13, 9, 230, 230)
  return c
}

function paintLeaves() {
  const c = document.createElement('canvas')
  c.width = c.height = tileSize
  const p = c.getContext('2d')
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
  const p = c.getContext('2d')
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

// The beveled sidewall slopes towards the player in orthographic projection.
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

function webGL(canvas, faces, context) {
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
  canvas.addEventListener('webglcontextrestored', () => renderer.render(scene, camera))
  return (items) => {
    const width = Math.round(canvas.clientWidth * Math.min(devicePixelRatio, 2.5))
    const height = Math.round((width * H) / W)
    if (canvas.width !== width) renderer.setSize(width, height, false)
    for (const group of pool) if (group) group.visible = false
    for (const item of items) {
      const { id, f, open, c, scale, rise } = item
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
      g.scale.setScalar(scale)
      g.children[1].material = materials[open ? 0 : 1][f]
    }
    renderer.render(scene, camera)
  }
}

// Some in-app browsers disable WebGL. Use the same board, input and textures.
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
      ctx.scale(item.scale, item.scale)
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

export function createBoard(stage, onPick, onBlocked) {
  const canvas = stage.querySelector('canvas')
  const targets = stage.querySelector('.targets')
  const faces = [...fruitNames.map((_, f) => paintFace(f)), paintLeaves()]
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true })
  canvas.dataset.mode = gl ? 'webgl' : 'canvas'
  const draw = gl ? webGL(canvas, faces, gl) : flat(canvas, faces)
  let items = [],
    frame,
    hover = -1
  let cells = [],
    buttons = []
  function render(now = performance.now()) {
    let next = false
    for (const item of items) {
      const t = reduced() ? 1 : Math.max(0, Math.min((now - item.at) / 240, 1))
      const a = 1 - t
      const focused = hover === item.id && item.open
      item.scale = (1 + 1.65 * a * a - 2.65 * a * a * a) * (focused ? 1.045 : 1)
      item.rise = (focused ? 0.068 : 0) + a * 0.3
      if (t < 1) next = true
    }
    draw(items)
    frame = next ? requestAnimationFrame(render) : 0
  }
  function refresh() {
    if (!frame) frame = requestAnimationFrame(render)
  }
  new ResizeObserver(refresh).observe(stage)
  function buildTargets() {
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
          ? onBlocked(btn.dataset.mark)
          : onPick(id, btn.getBoundingClientRect())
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
  return (run, positions, animate = false) => {
    if (cells !== positions) {
      cells = positions
      hover = -1
      buildTargets()
    }
    items = []
    const now = performance.now()
    const found = cells.length / 3 - remaining(run)
    const leaves = traits(run.level).leaves
    cells.forEach((c, id) => {
      const f = run.board[id],
        btn = buttons[id]
      btn.hidden = f < 0
      if (f < 0) return
      const obstruction = blocked(run, cells, id, found)
      const open = !obstruction
      const mark =
        obstruction === 'covered'
          ? leaves
            ? 'leaves'
            : ''
          : obstruction || (c.key && !run.mixes ? 'key' : '')
      btn.classList.toggle('bud', !!(open && c.bud && !run.mixes))
      const previous = btn.dataset.mark
      if (previous !== mark) {
        btn.dataset.mark = mark
        btn.innerHTML =
          mark === 'vine'
            ? '<i class="ivy">❧</i>'
            : mark && mark !== 'leaves'
              ? '<i>' + icon(mark) + '</i>'
              : ''
        if (previous && !mark && !animate && !reduced()) {
          btn.animate(
            [
              { background: '#fffcba', opacity: 0.8 },
              { background: 'transparent', opacity: 0 },
            ],
            { duration: 280 }
          )
        }
      }
      const prefix = { vine: 'Лоза · ', ice: 'Лёд · ', lock: 'Замок · ', key: 'Ключ · ' }
      btn.setAttribute(
        'aria-label',
        mark === 'leaves'
          ? 'Под листьями'
          : (prefix[mark] || (open && c.bud && !run.mixes ? 'Цветок · ' : '')) + fruitNames[f]
      )
      btn.setAttribute('aria-disabled', String(!open))
      btn.tabIndex = open ? 0 : -1
      items.push({
        id,
        c,
        f: mark === 'leaves' ? fruitNames.length : f,
        open,
        at: animate ? now + (c.y + 2) * 26 + c.z * 30 : 0,
      })
    })
    cancelAnimationFrame(frame)
    render()
  }
}
