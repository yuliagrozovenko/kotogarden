import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { unzipSync } from 'fflate'
import { launchBrowser } from './browser.mjs'
import { deal, fresh, layout, start } from '../src/game.js'

const hud = process.argv.includes('--hud')
const [beforeArchive, afterArchive = 'release/web.zip'] = process.argv.slice(2).filter((x) => x !== '--hud')
if (!beforeArchive) throw Error('node scripts/measure-board.mjs <before web.zip> [after web.zip] [--hud]')
const hash = (data) => createHash('sha256').update(data).digest('hex')
const seed = { ...fresh(), stars: Array(499).fill(3), run: start(500) }
const moves = deal(seed.run, layout(500)).slice(0, 18)
const browser = await launchBrowser()
const types = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript',
  css: 'text/css',
  webp: 'image/webp',
  woff2: 'font/woff2',
  svg: 'image/svg+xml',
}
async function measure(bundle) {
  const p = await browser.newPage({
    viewport: { width: 320, height: 568 },
    deviceScaleFactor: 1,
    hasTouch: true,
    reducedMotion: 'reduce',
  })
  const errors = []
  p.on('pageerror', (err) => errors.push(err.message))
  await p.addInitScript((profile) => {
    localStorage.setItem('kotogarden_v2:browser', JSON.stringify(profile))
    const get = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type === 'webgl2' ? null : get.call(this, type, ...args)
    }
  }, seed)
  await p.route('**/*', (route) => {
    const u = new URL(route.request().url())
    const name = u.pathname.slice(1)
    if (u.hostname !== 'measure.invalid' || !bundle[name]) {
      errors.push(u.href)
      return route.abort()
    }
    return route.fulfill({ contentType: types[name.split('.').at(-1)], body: Buffer.from(bundle[name]) })
  })
  await p.goto('https://measure.invalid/index.html')
  await p.waitForSelector('#game')
  assert.equal(await p.locator('#stage canvas').getAttribute('data-mode'), 'canvas')
  const result = await p.evaluate(
    ({ moves, hud }) => {
      const board = document.querySelector('.targets')
      const buttons = [...board.children]
      const observer = new MutationObserver(() => {})
      const panels = [...document.querySelectorAll('#coins,#level,#score,#progress,#sound,#tray,.tools')]
      const history = []
      if (hud) {
        for (const panel of panels)
          observer.observe(panel, { subtree: true, attributes: true, childList: true, characterData: true })
        observer.observe(document.querySelector('#game'), {
          attributes: true,
          attributeFilter: ['data-terrain'],
        })
      } else observer.observe(board, { subtree: true, attributes: true })
      for (const id of moves) {
        const tile = buttons[id]
        if (tile.hidden || tile.getAttribute('aria-disabled') !== 'false')
          throw Error('Недоступная плитка ' + id)
        tile.click()
        if (hud)
          history.push([document.querySelector('#game').dataset.terrain, ...panels.map((el) => el.outerHTML)])
      }
      const writes = {}
      for (const { attributeName, type } of observer.takeRecords()) {
        const key = attributeName ?? type
        writes[key] = (writes[key] ?? 0) + 1
      }
      observer.disconnect()
      const c = document.querySelector('#stage canvas')
      return {
        writes,
        history,
        pixels: c.getContext('2d').getImageData(0, 0, c.width, c.height).data.join(','),
        board: buttons.map((b) => [
          b.hidden,
          b.dataset.mark,
          b.className,
          b.ariaLabel,
          b.tabIndex,
          b.ariaDisabled,
        ]),
        tray: document.querySelector('#tray').innerHTML,
        score: document.querySelector('#score').textContent,
      }
    },
    { moves, hud }
  )
  await p.close()
  assert.deepEqual(errors, [])
  const { pixels, writes, ...state } = result
  return {
    hashes: [hash(pixels), hash(JSON.stringify(state))],
    writes,
    total: Object.values(writes).reduce((a, b) => a + b, 0),
  }
}

try {
  const a = unzipSync(await readFile(beforeArchive))
  const b = unzipSync(await readFile(afterArchive))
  for (let i = 1; i <= 3; i++) {
    const before = await measure(a)
    const after = await measure(b)
    assert.deepEqual(after.hashes, before.hashes)
    assert.ok(after.total < before.total / 2)
    console.log(
      JSON.stringify({
        run: i,
        scope: hud ? 'hud' : 'board',
        before: before.total,
        after: after.total,
        beforeByAttribute: before.writes,
        afterByAttribute: after.writes,
        pixels: after.hashes[0],
        board: after.hashes[1],
      })
    )
  }
} finally {
  await browser.close()
}
