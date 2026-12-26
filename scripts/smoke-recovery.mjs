import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { launchBrowser } from './browser.mjs'

const out = resolve(process.argv[2] || 'dist/board-recovery')
await mkdir(out, { recursive: true })
const browser = await launchBrowser()
const game = pathToFileURL(resolve('release/Kotogarden.html')).href
const errors = []

async function check(viewport, canvasOnly) {
  const page = await browser.newPage({ viewport, hasTouch: true, reducedMotion: 'reduce' })
  page.on('pageerror', (e) => errors.push(e.message))
  if (canvasOnly)
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
        return kind === 'webgl2' ? null : original.call(this, kind, ...args)
      }
    })
  await page.goto(game)
  await page.locator('dialog[open] .welcome-play').click()
  const tiles = page.locator('.targets button[aria-disabled="false"]:visible')
  const status = async () =>
    page.evaluate(() => JSON.parse(localStorage.getItem('kotogarden_v2:browser')).run)
  const marker = (mode) => page.locator('canvas[data-mode="' + mode + '"]')
  async function inspect(mode, name) {
    await marker(mode).waitFor()
    await page.waitForTimeout(450)
    // Sample the composite output instead of the default WebGL drawing buffer,
    // which the browser can legitimately clear after each composited frame.
    const shot = await page.screenshot({ path: resolve(out, viewport.width + '-' + name + '.png') })
    const samples = await tiles.evaluateAll(async (buttons, encoded) => {
      const pixels = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))
      const image = await createImageBitmap(new Blob([pixels], { type: 'image/png' }))
      const surface = document.createElement('canvas')
      surface.width = image.width
      surface.height = image.height
      const ctx = surface.getContext('2d', { willReadFrequently: true })
      ctx.drawImage(image, 0, 0)
      const result = buttons.map((b) => {
        const rect = b.getBoundingClientRect()
        const width = Math.max(2, Math.floor(rect.width * 0.54)),
          height = Math.max(2, Math.floor(rect.height * 0.54))
        const data = ctx.getImageData(
          rect.x + (rect.width - width) / 2,
          rect.y + (rect.height - height) / 2,
          width,
          height
        ).data
        let light = 0
        for (let i = 0; i < data.length; i += 4)
          if (Math.max(data[i], data[i + 1], data[i + 2]) >= 100) light++
        return light / (width * height)
      })
      image.close()
      return result
    }, shot.toString('base64'))
    assert.ok(samples.length > 1)
    assert.ok(
      samples.every((value) => value > 0.25),
      'Black tile at ' + name + ' ' + samples.join(',')
    )
    console.log(
      viewport.width,
      mode,
      name,
      samples.length,
      'tiles, minimum bright fraction',
      Math.min(...samples).toFixed(3)
    )
  }
  const initial = canvasOnly ? 'canvas' : 'webgl'
  await inspect(initial, 'start')
  await tiles.first().tap()
  await page.locator('.filled').first().waitFor()
  const afterPick = await status()
  if (!canvasOnly) {
    await marker('webgl').evaluate((surface) => {
      window.testReset = surface.getContext('webgl2').getExtension('WEBGL_lose_context')
      window.testReset.loseContext()
    })
    await inspect('canvas', 'lost')
    assert.deepEqual(await status(), afterPick)
  }
  await marker('canvas').evaluate((surface) => surface.dispatchEvent(new Event('contextrestored')))
  await inspect('canvas', 'repaint')
  assert.deepEqual(await status(), afterPick)
  await tiles.first().tap()
  await page.locator('.filled').nth(1).waitFor()
  const afterSecond = await status()
  if (!canvasOnly) {
    await page.evaluate(() => window.testReset.restoreContext())
    await inspect('webgl', 'restored')
    assert.deepEqual(await status(), afterSecond)
  }
  await page.reload()
  await page.locator('dialog[open] .welcome-play').click()
  await page.locator('.filled').nth(1).waitFor()
  assert.deepEqual(await status(), afterSecond)
  await page.close()
}
try {
  await check({ width: 1280, height: 720 }, false)
  await check({ width: 390, height: 844 }, true)
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
