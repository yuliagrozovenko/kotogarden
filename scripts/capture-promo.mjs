// Снимаем автономную сборку без накладок. Профиль нужен только для перехода
// к нужной главе; и поле, и содержимое лотка формируются самой игрой.
import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { launchBrowser } from './browser.mjs'
import { bouquetTrail, deal, fresh, layout, start } from '../src/game.js'

const out = process.argv[2] || 'release/screens'
await mkdir(out, { recursive: true })
const browser = await launchBrowser()
const errors = []
const local = pathToFileURL(resolve('release/Kotogarden.html')).href
const desktop = { width: 1280, height: 720 }
const mobile = { width: 360, height: 640 }
const vk = { width: 1200, height: 600 }
await mkdir(resolve(out, 'vk'), { recursive: true })
await mkdir(resolve(out, 'publishing'), { recursive: true })

async function capture(name, level, turns, phone = false, album = false) {
  const page = await browser.newPage({
    viewport: phone ? mobile : name.startsWith('vk/') ? vk : desktop,
    hasTouch: phone,
    deviceScaleFactor: phone ? 2 : 1,
  })
  page.on('pageerror', (err) => errors.push(err.message))
  const run = start(level)
  const seed = { ...fresh(), stars: Array(album ? 15 : level - 1).fill(3), run }
  if (album) seed.flowers = bouquetTrail(seed, 0).levels
  await page.addInitScript(
    (profile) => localStorage.setItem('kotogarden_v2:browser', JSON.stringify(profile)),
    seed
  )
  await page.goto(local)
  await page.locator('dialog[open] .welcome-play').click()
  await page.waitForSelector('#game:not([hidden]):not([inert])')
  await page.evaluate(() => document.fonts.ready)
  assert.equal(await page.textContent('#level'), 'Уровень ' + level)
  await page.waitForTimeout(1250)
  for (const id of deal(run, layout(level)).slice(0, turns)) {
    const target = page.locator('.targets button').nth(id)
    assert.equal(await target.getAttribute('aria-disabled'), 'false')
    if (phone) await target.tap()
    else await target.click()
    await page.waitForTimeout(260)
  }
  if (album) {
    await page.click('#map')
    await page.click('[data-act=records]')
    await page.click('[data-act=listen]')
    await page.waitForSelector('.spinning')
  } else {
    assert.ok(!(await page.locator('dialog').isVisible()))
    await page.mouse.move(5, 5)
  }
  await page.waitForTimeout(750)
  await page.screenshot({ path: resolve(out, name + '.jpg'), quality: 95 })
  console.log(name, level, turns, await page.locator('.filled').count(), await page.textContent('#score'))
  await page.close()
}

try {
  // Оригинальный арт игры в отдельном формате карточки Яндекс Игр.
  const art = await browser.newPage({ viewport: { width: 800, height: 470 } })
  const cover = (await readFile('promo/cover.jpg')).toString('base64')
  await art.setContent(
    '<style>body{margin:0}img{object-fit:cover;width:100%;height:100%;display:block}</style><img alt="Котосад" src="data:image/jpeg;base64,' +
      cover +
      '">'
  )
  await art.evaluate(() => document.images[0].decode())
  await art.screenshot({ path: resolve(out, 'cover-yandex.png') })
  await art.close()
  await capture('gameplay', 1, 2)
  for (const n of [46, 95, 180, 500]) await capture('level-' + n, n, 5)
  await capture('mobile', 16, 2, true)
  await capture('mobile-241', 241, 5, true)
  await capture('mobile-500', 500, 5, true)
  await capture('publishing/level4-current', 4, 5)
  for (const n of [1, 46, 95, 180, 500]) await capture('vk/level-' + n, n, n === 1 ? 2 : 5)
  await capture('records', 1, 0, false, true)
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
