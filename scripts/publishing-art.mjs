import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { launchBrowser } from './browser.mjs'

// Макеты собираются из исходных иллюстраций игры, без снимков поля и HUD.
const out = 'promo/publishing/'
await mkdir(out, { recursive: true })
const data = async (file, type) => 'data:' + type + ';base64,' + (await readFile(file)).toString('base64')
const browser = await launchBrowser()
try {
  const page = await browser.newPage()
  const resources = {
    orchard: await data('src/art/orchard.webp', 'image/webp'),
    fruits: await data('src/art/fruit.webp', 'image/webp'),
    cat: await data('promo/icon.png', 'image/png'),
    font: await data('node_modules/@fontsource/nunito/files/nunito-cyrillic-900-normal.woff2', 'font/woff2'),
  }
  const layouts = [
    ['hero-desktop', 1560, 520],
    ['hero-mobile', 1400, 1400],
    ['social', 1200, 630],
    ['maskable', 512, 512],
    ['developer', 512, 512],
  ]
  for (const [name, w, h] of layouts) {
    const image = await page.evaluate(
      async ({ resources: r, name, w, h }) => {
        const image = async (src) => {
          const i = new Image()
          i.src = src
          await i.decode()
          return i
        }
        const f = await new FontFace('Nunito', 'url(' + r.font + ')').load()
        document.fonts.add(f)
        const canvas = document.createElement('canvas')
        canvas.width = w
        canvas.height = h
        const c = canvas.getContext('2d', { alpha: false })
        c.imageSmoothingQuality = 'high'
        const dot = (x, y, r, fill) => {
          c.fillStyle = fill
          c.beginPath()
          c.arc(x, y, r, 0, Math.PI * 2)
          c.fill()
        }
        if (name === 'developer') {
          c.fillStyle = '#063c37'
          c.fillRect(0, 0, w, h)
          c.translate(256, 262)
          for (let i = 0; i < 6; i++) {
            c.rotate(Math.PI / 3)
            c.fillStyle = i % 2 ? '#f4faf2' : '#82e1be'
            c.beginPath()
            c.ellipse(0, -95, 53, 93, 0.25, 0, Math.PI * 2)
            c.fill()
          }
          dot(0, 0, 82, '#063c37')
          dot(0, 0, 65, '#ffb320')
          dot(-19, -18, 18, '#fff6b8')
        } else if (name === 'maskable') {
          c.fillStyle = '#39a889'
          c.fillRect(0, 0, w, h)
          dot(256, 256, 207, '#ffdc7f')
          c.beginPath()
          c.arc(256, 256, 195, 0, Math.PI * 2)
          c.clip()
          c.drawImage(await image(r.cat), 61, 61, 390, 390)
        } else {
          const mobile = w === h,
            wide = w === 1560,
            bg = await image(r.orchard)
          const bw = mobile ? w * 1.78 : w,
            bh = (bg.height * bw) / bg.width
          c.drawImage(bg, 0, (h - bh) * (wide ? 0.565 : 0.5), bw, bh)
          const fruits = await image(r.fruits)
          const unit = mobile ? 221 : wide ? 158 : 164
          const x = mobile ? 980 : wide ? 822 : 664,
            y = mobile ? 985 : wide ? 362 : 442
          for (const [i, id] of [
            [-1, 0],
            [0, 1],
            [1, 5],
          ]) {
            c.save()
            c.translate(x + i * unit * 1.1, y + Math.abs(i) * 16)
            c.rotate(i * 0.12)
            c.shadowColor = '#50220d8c'
            c.shadowBlur = 15
            c.shadowOffsetY = 12
            c.beginPath()
            c.roundRect(-unit / 2, -unit / 2, unit, unit, unit * 0.2)
            c.fillStyle = '#fff9d8'
            c.fill()
            c.shadowColor = 'transparent'
            c.strokeStyle = '#ed9b29'
            c.lineWidth = 7
            c.stroke()
            const sw = fruits.width / 4,
              sh = fruits.height / 3
            c.drawImage(
              fruits,
              (id % 4) * sw,
              Math.floor(id / 4) * sh,
              sw,
              sh,
              -unit * 0.44,
              -unit * 0.44,
              unit * 0.88,
              unit * 0.88
            )
            c.restore()
          }
          const sz = mobile ? 240 : wide ? 189 : 175,
            ty = mobile ? 304 : wide ? 216 : 247
          c.font = sz + 'px Nunito'
          c.lineJoin = 'round'
          c.textAlign = 'center'
          const tx = mobile ? w / 2 : x
          c.strokeStyle = '#7d260d'
          c.lineWidth = sz * 0.15
          c.strokeText('Котосад', tx, ty + 7)
          c.strokeStyle = '#fff4c2'
          c.lineWidth = sz * 0.085
          c.strokeText('Котосад', tx, ty)
          const g = c.createLinearGradient(0, ty - sz * 0.7, 0, ty)
          g.addColorStop(0, '#ffec36')
          g.addColorStop(0.95, '#ff8204')
          c.fillStyle = g
          c.fillText('Котосад', tx, ty)
        }
        return canvas.toDataURL(w > 512 ? 'image/jpeg' : 'image/png', 0.95).split(',')[1]
      },
      { resources, name, w, h }
    )
    await writeFile(out + name + (w > 512 ? '.jpg' : '.png'), Buffer.from(image, 'base64'))
  }
} finally {
  await browser.close()
}

// Короткий бесшовный цикл: лепестки вращаются вокруг сердцевины.
const fixed = (k) => ({ a: 0, k })
const petals = Array.from({ length: 6 }, (_, i) => ({
  ty: 'el',
  nm: 'Лепесток ' + i,
  p: fixed([Math.round(23 * Math.sin((Math.PI * i) / 3)), Math.round(23 * Math.cos((Math.PI * i) / 3))]),
  s: fixed([24, 24]),
  d: 1,
}))
const group = (name, shapes, color) => ({
  ty: 'gr',
  nm: name,
  it: [
    ...shapes,
    { ty: 'fl', c: fixed(color), o: fixed(100), r: 1 },
    {
      ty: 'tr',
      p: fixed([0, 0]),
      a: fixed([0, 0]),
      s: fixed([100, 100]),
      r: fixed(0),
      o: fixed(100),
      sk: fixed(0),
      sa: fixed(0),
    },
  ],
})
const animation = {
  v: '5.7.4',
  w: 96,
  h: 96,
  fr: 30,
  ip: 0,
  op: 90,
  ddd: 0,
  assets: [],
  layers: [
    {
      ddd: 0,
      ind: 1,
      ty: 4,
      nm: 'Сад',
      sr: 1,
      ks: {
        o: fixed(100),
        p: fixed([48, 48, 0]),
        a: fixed([0, 0, 0]),
        s: fixed([100, 100, 100]),
        r: {
          a: 1,
          k: [
            { t: 0, s: [0], e: [60], i: { x: [0.66], y: [0.66] }, o: { x: [0.33], y: [0.33] } },
            { t: 90, s: [60] },
          ],
        },
      },
      ao: 0,
      shapes: [
        group(
          'Солнце',
          [{ ty: 'el', nm: 'Серединка', p: fixed([0, 0]), s: fixed([27, 27]), d: 1 }],
          [1, 0.65, 0.06, 1]
        ),
        group('Цветок', petals, [0.1, 0.69, 0.45, 1]),
      ],
      ip: 0,
      op: 90,
      st: 0,
      bm: 0,
    },
  ],
}
await writeFile(out + 'animated.json', JSON.stringify(animation) + '\n')
