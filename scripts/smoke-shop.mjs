import { once } from 'node:events'
import { application } from '../server/http.js'
import { launchBrowser } from './browser.mjs'
import { createHmac, createHash } from 'node:crypto'
import { readFile, mkdir } from 'node:fs/promises'
import { unzipSync } from 'fflate'
import assert from 'node:assert/strict'
import { createService } from '../server/service.js'
import { site } from '../server/web.js'
import { GAME, ids, EFFECT, UNIT } from '../src/product.js'

const browser = await launchBrowser()
const errors = []
const prices = (mult) =>
  JSON.stringify(Object.fromEntries(ids.map((id, i) => [id, [15, 10, 3, 12][i] * mult])))
const config = {
  VK_DATABASE: ':memory:',
  VK_MODE: 'test',
  VK_TESTERS: 'vk:42,ok:42',
  VK_APP_ID: '123',
  VK_SECRET: 'fixture-local-vk',
  OK_APP_ID: '234',
  OK_APP_SECRET: 'fixture-local-ok',
  OK_APP_KEY: 'local-app',
  VK_PRICES_VK: prices(1),
  VK_PRICES_OK: prices(7),
  WEB_ENABLE: '1',
}
const service = createService(config, { web: site(config) })
function sign(p, secret = config.VK_SECRET) {
  const text = Object.keys(p)
    .sort()
    .map((k) => k + '=' + p[k])
    .join('')
  return {
    ...p,
    sig: createHash('md5')
      .update(text + secret)
      .digest('hex'),
  }
}
function launch(network) {
  const p = {
    vk_app_id: '123',
    vk_client: network,
    vk_ts: String(Math.floor(Date.now() / 1000)),
    vk_user_id: '42',
  }
  if (network === 'ok') Object.assign(p, { vk_ok_user_id: '91', vk_ok_app_id: '234' })
  const text = new URLSearchParams(Object.entries(p).sort()).toString()
  return text + '&sign=' + createHmac('sha256', config.VK_SECRET).update(text).digest('base64url')
}
try {
  await mkdir('release/screens', { recursive: true })
  for (const net of ['vk', 'ok', 'site']) {
    const web = net === 'site'
    const zip = unzipSync(
      await readFile('release/' + (web ? 'site' : net === 'ok' ? 'ok' : 'vk-paid') + '.zip')
    )
    const p = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' })
    p.setDefaultTimeout(22000)
    p.on('pageerror', (e) => errors.push(e.message))
    let counter = 1000
    await p.exposeFunction('completeOrder', (item) => {
      const ok = net === 'ok',
        uid = ok ? '91' : '42'
      const q = {
        item,
        app_id: ok ? '234' : '123',
        site: net,
        user_id: uid,
        receiver_id: uid,
        notification_type: 'get_item_test',
        order_id: String(++counter),
      }
      const { price, item_id } = service.vkCallback(sign(q)).response
      if (ok)
        service.okCallback(
          sign(
            {
              method: 'callbacks.payment',
              uid,
              transaction_time: '2026-12-01 10:00:00',
              transaction_id: q.order_id,
              amount: String(price),
              product_code: item_id,
              application_key: config.OK_APP_KEY,
            },
            config.OK_APP_SECRET
          )
        )
      else
        service.vkCallback(
          sign({
            ...q,
            notification_type: 'order_status_change_test',
            item_id,
            item_price: String(price),
            status: 'chargeable',
          })
        )
    })
    await p.addInitScript((launchQuery) => {
      window.addEventListener('message', async (e) => {
        const { handler, params, type } = e.data
        if (type !== 'vk-connect') return
        if (handler === 'VKWebAppShowOrderBox') await window.completeOrder(params.item)
        const handlers = ['VKWebAppShowOrderBox', 'VKWebAppStorageGet', 'VKWebAppStorageSet']
        window.postMessage(
          {
            type: handler + 'Result',
            data: {
              ...(handler === 'VKWebAppGetLaunchParams'
                ? Object.fromEntries(new URLSearchParams(launchQuery))
                : {}),
              request_id: params.request_id,
              keys: [],
              supportedHandlers: handlers,
              handlers,
              result: true,
              status: 'success',
            },
          },
          '*'
        )
      })
    }, launch(net))
    await p.route('**/*', async (r) => {
      const req = r.request(),
        url = new URL(req.url()),
        path = url.pathname.slice(1)
      if (url.hostname === 'test.invalid' && path.startsWith('api/game/')) {
        const body = req.postDataJSON()
        try {
          const result = service.api(path.slice(9), body, req.headers().authorization?.slice(7))
          return r.fulfill({ json: result })
        } catch (e) {
          errors.push(path + ' ' + e.status)
          return r.fulfill({ status: e.status || 503, json: {} })
        }
      }
      if (url.hostname === 'test.invalid' && zip[path])
        return r.fulfill({
          body: Buffer.from(zip[path]),
          contentType: {
            html: 'text/html; charset=utf-8',
            js: 'text/javascript',
            css: 'text/css',
            woff2: 'font/woff2',
            webp: 'image/webp',
            svg: 'image/svg+xml',
          }[path.split('.').pop()],
        })
      errors.push(url.pathname)
      return r.abort()
    })
    const click = (key) => p.click('[data-act="' + key + '"]')
    const shop = async () => {
      if (GAME === 'kotogarden') {
        await p.waitForSelector('.slot')
        if (!web) await click('resume')
        await p.click('#shop')
      } else {
        await p.waitForSelector(GAME === 'guild-isles' ? '#i0' : '#go:enabled')
        await p.click('#menu')
        await click('shop')
      }
    }
    if (net === 'ok') {
      await p.goto('https://test.invalid/index.html?vk_user_id=42&vk_client=ok')
      await shop()
      await p.waitForSelector('[data-cost="' + EFFECT + '"]')
      const incomplete = new URLSearchParams(launch(net))
      incomplete.delete('vk_ts')
      incomplete.delete('vk_ok_app_id')
      await p.goto('https://test.invalid/index.html?' + incomplete)
    } else await p.goto('https://test.invalid/index.html' + (web ? '' : '?' + launch(net)))
    await shop()
    if (web) {
      await Promise.all([p.waitForEvent('load'), click('create')])
      await shop()
      await click('reveal')
      assert.match(await p.inputValue('#my-code'), /^[a-zA-Z0-9_-]{32}$/)
      assert.equal(await p.locator('[data-cost]').count(), 0)
    } else {
      await p.waitForSelector('[data-cost="' + EFFECT + '"]')
      await p.locator('.boutique').scrollIntoViewIfNeeded()
      if (net === 'ok') await p.screenshot({ path: 'release/screens/boutique.jpg', quality: 90 })
      assert.ok(await p.locator('dialog').evaluate((n) => n.scrollWidth <= n.clientWidth + 1))
      await click('effect')
      await p.getByText('Выключить эффект', { exact: true }).waitFor()
      await click(ids[2])
      await p.getByText('Перевести 100 в игру', { exact: true }).waitFor()
      await click('transfer')
      await p.getByText('В игре +100 ' + UNIT, { exact: true }).waitFor()
      await p.reload()
      await shop()
      await click('restore')
      await p.getByText('Покупки проверены', { exact: true }).waitFor()
      await p.getByText('Выключить эффект', { exact: true }).waitFor()
      assert.equal(await p.locator('[data-act=transfer]').count(), 0)
      await click('back')
      if (GAME !== 'kotogarden') await click('play')
      if (net === 'ok') {
        await p.setViewportSize({ width: 1100, height: 680 })
        if (['neon-run', 'sunrift'].includes(GAME)) await p.click('#go')
        await p.waitForTimeout(500)
        await p.screenshot({ path: 'release/screens/edition.jpg', quality: 95 })
      }
    }
    console.log(net, 'store and profile OK')
    await p.close()
  }
  await verifyOkProgress('off')
  await verifyOkProgress('test')
  assert.deepEqual(errors, [])
} finally {
  if (errors.length) console.error(errors)
  await browser.close()
  service.close()
}

// Между вкладками нет общего localStorage. Единственный мост между ними — настоящий HTTP API с временной SQLite.
async function verifyOkProgress(mode) {
  const local = application({
    ...config,
    WEB_ENABLE: '0',
    VK_MODE: mode,
    VK_PAUSE_SALES: '1',
    VK_PRICES_OK: mode === 'test' ? config.VK_PRICES_OK : '',
    VK_PRICES_VK: mode === 'test' ? config.VK_PRICES_VK : '',
  })
  local.listen(0, '127.0.0.1')
  await once(local, 'listening')
  const base = 'http://127.0.0.1:' + local.address().port
  async function visit(net, step) {
    const mobile = step === 'resume'
    const page = await browser.newPage({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1100, height: 680 },
      hasTouch: mobile,
      reducedMotion: 'reduce',
    })
    page.setDefaultTimeout(20000)
    page.on('pageerror', (e) => errors.push(e.message))
    const data = unzipSync(await readFile('release/' + (net === 'ok' ? 'ok' : 'vk-paid') + '.zip'))
    await page.route('**/*', async (r) => {
      const parsed = new URL(r.request().url())
      if (parsed.origin !== base) {
        errors.push('External request during OK smoke')
        return r.abort()
      }
      if (parsed.pathname.startsWith('/api/game/')) return r.continue()
      const key = parsed.pathname.slice(1)
      if (!Object.hasOwn(data, key)) {
        errors.push('Unexpected path: ' + key)
        return r.abort()
      }
      return r.fulfill({
        body: Buffer.from(data[key]),
        contentType: {
          html: 'text/html; charset=utf-8',
          js: 'text/javascript',
          css: 'text/css',
          woff2: 'font/woff2',
          webp: 'image/webp',
          svg: 'image/svg+xml',
        }[key.split('.').pop()],
      })
    })
    await page.addInitScript(() => {
      window.usedBridgeStorage = false
      window.addEventListener('message', ({ data: { handler, params, type } }) => {
        if (type !== 'vk-connect') return
        if (handler === 'VKWebAppStorageGet' || handler === 'VKWebAppStorageSet')
          window.usedBridgeStorage = true
        window.postMessage(
          {
            type: handler + 'Result',
            data: {
              request_id: params.request_id,
              handlers: [],
              supportedHandlers: [],
              result: handler === 'VKWebAppInit',
            },
          },
          '*'
        )
      })
    })
    const session = page.waitForResponse(base + '/api/game/session')
    await page.goto(base + '/index.html?' + launch(net))
    const response = await session
    assert.equal(response.status(), 200)
    const { state, profile } = await response.json()
    assert.equal(state.test, mode === 'test')
    assert.equal(state.network, net)
    assert.deepEqual(state.prices, {})
    const resume = page.locator('[data-act=resume]')
    assert.equal(await resume.textContent(), mobile ? 'Продолжить' : 'Играть')
    await resume.click()
    assert.equal(await page.locator('.slot.filled').count(), mobile ? 1 : 0)
    if (step === 'first') {
      const saved = page.waitForResponse(
        (r) =>
          r.url() === base + '/api/game/save' && r.request().postDataJSON().profile?.run?.tray?.length === 1
      )
      await page.locator('.targets button[aria-disabled=false]:visible').first().click()
      assert.equal((await saved).status(), 200)
    } else if (mobile) {
      assert.equal(profile.run.tray.length, 1)
      await page.tap('#shop')
      await page.waitForSelector('dialog[open]')
      assert.equal(await page.locator('[data-cost],[data-act=gold],[href="/shop"]').count(), 0)
    }
    assert.equal(await page.evaluate(() => window.usedBridgeStorage), false)
    await page.close()
  }
  try {
    await visit('ok', 'first')
    await visit('ok', 'resume')
    await visit('vk', 'independent')
    console.log(
      'OK: signed profile, two isolated contexts, separate VK progress, no orders or Bridge storage · ' +
        mode +
        ' OK'
    )
  } finally {
    await new Promise((resolve) => local.close(resolve))
  }
}
