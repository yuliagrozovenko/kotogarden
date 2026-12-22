import { launchBrowser } from './browser.mjs'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

// Это именно HTML из APK в Chromium. Физический Android и системный Back проверяются отдельно.
const browser = await launchBrowser()
const tablet = process.argv.includes('--tablet')
const screenshots = tablet || process.argv.includes('--screens')
const origin = 'https://appassets.androidplatform.net/index.html'
const act = (id) => '[data-act="' + id + '"]'
try {
  for (const mode of ['rustore', 'rustore-demo']) {
    const file = await readFile('dist/' + mode + '/index.html')
    const demo = mode.endsWith('demo')
    const page = await browser.newPage({
      viewport: tablet ? { width: 1024, height: 768 } : { width: 360, height: 640 },
      hasTouch: true,
      isMobile: true,
      deviceScaleFactor: tablet ? 2 : screenshots ? 3 : 1,
    })
    page.setDefaultTimeout(15000)
    const requests = [],
      errors = []
    page.on('pageerror', (error) => errors.push(String(error)))
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text())
    })
    await page.route('**/*', (route) => {
      if (route.request().url() === origin)
        return route.fulfill({ contentType: 'text/html; charset=utf-8', body: file })
      requests.push(route.request().url())
      return route.abort()
    })
    const storageKey = 'kotogarden_v2:' + mode
    const saved = () => page.evaluate((k) => JSON.parse(localStorage[k]), storageKey)
    const screenshot = async (id) => {
      if (screenshots && !demo) {
        await page.waitForTimeout(600)
        await page.screenshot({
          path: (tablet ? 'promo/rustore/tablet/' : 'promo/rustore/screenshots/') + id + '.jpg',
          quality: 94,
        })
      }
    }
    const back = async (consumed = true) =>
      assert.equal(await page.evaluate(() => window.kotoAndroid.back()), consumed)
    const loaded = async () => {
      await page.waitForSelector('.welcome-play')
      await back(false)
      await page.tap('[data-act=rules]')
      await back()
      await page.tap('.welcome-play')
      await page.waitForSelector('#game:not([hidden]):not([inert])')
    }
    await page.goto(origin)
    await loaded()
    await screenshot('1-board')
    await page.tap('#heading')
    await back()
    assert.equal(await page.isVisible('#modal'), false)
    await page.locator('.targets button[aria-disabled=false]:visible').first().tap()
    await page.waitForFunction(
      (k) => JSON.parse(localStorage[k] || 'null')?.run.tray.length === 1,
      storageKey
    )
    const move = await saved()
    await page.reload()
    await loaded()
    assert.deepEqual((await saved()).run, move.run)
    await page.evaluate(() => window.kotoAndroid.pause(true))
    assert.ok(await page.locator('#game').evaluate((el) => el.inert))
    await back()
    assert.equal(await page.isVisible('#modal'), false)
    await page.evaluate(() => window.kotoAndroid.pause(false))
    await back()
    assert.match(await page.textContent('#account'), demo ? /Демо без списаний/ : /Котосад офлайн/)
    assert.equal(await page.locator(act('login')).count(), 0)
    await back(false)
    await page.tap(act('resume'))
    await page.tap('#map')
    await screenshot('2-map')
    await page.tap(act('records'))
    await screenshot('3-music')
    await back()
    assert.ok(await page.isVisible(act('records')))
    await page.tap(act('glade'))
    await page.tap(act('fitting'))
    await back()
    assert.ok(await page.isVisible(act('fitting')))
    await back()
    assert.ok(await page.isVisible(act('glade')))
    await back()
    await page.tap('#shop')
    assert.equal(await page.locator(act('ad') + ',' + act('gold')).count(), 0)
    if (demo) {
      await page.tap(act('demo-golden_tray'))
      await back()
      assert.equal((await saved()).androidDemo, undefined)
      for (const id of ['daily_demo', 'kotogarden_100', 'kotogarden_500', 'firefly_garden', 'golden_tray']) {
        await page.tap(act('demo-' + id))
        assert.match(await page.textContent('#modal'), /Денег не спишем/)
        await page.tap(act('confirm-demo'))
      }
      const state = await saved()
      assert.equal(state.coins, move.coins + 640)
      assert.ok(state.androidDemo.firefly_garden && state.androidDemo.golden_tray)
      await page.reload()
      await loaded()
      await page.tap('#shop')
      assert.match(await page.textContent('#modal'), /Золотой лоток активен/)
      assert.equal(await page.locator(act('demo-daily_demo') + ',' + act('demo-golden_tray')).count(), 0)
    } else {
      assert.equal(await page.locator('[data-act^="demo-"]').count(), 0)
      assert.doesNotMatch(await page.textContent('#modal'), /реклам|списан|Демо|₽/i)
    }
    await back()
    for (const [width, height] of [
      [640, 360],
      [320, 568],
      [412, 915],
    ]) {
      await page.setViewportSize({ width, height })
      await page.waitForFunction(() =>
        ['stage', 'shop', 'tray', 'magic', 'settings'].every((id) => {
          const r = document.getElementById(id).getBoundingClientRect()
          return (
            r.width > 0 &&
            r.height > 0 &&
            r.left >= -1 &&
            r.top >= -1 &&
            r.bottom <= innerHeight + 1 &&
            r.right <= innerWidth + 1
          )
        })
      )
    }
    assert.deepEqual(
      await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('kotogarden_v2:'))),
      [storageKey]
    )
    assert.deepEqual(requests, [])
    assert.deepEqual(errors, [])
    await page.close()
    console.log(
      mode + ': OK · ход, перезапуск, пауза, Назад, карта, пластинки, магазин, 4 размера, 0 внешних запросов'
    )
  }
} finally {
  await browser.close()
}
