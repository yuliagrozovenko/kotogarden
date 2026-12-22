import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { mkdtemp, mkdir, writeFile, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { pathToFileURL } from 'node:url'
import { unzipSync } from 'fflate'
import { launchBrowser } from './browser.mjs'

// Оба архива проверяются как поставлены. Поставщика заменяет перехват; сетевых вызовов наружу нет.
const files = unzipSync(await readFile('release/site.zip'))
const publication = process.argv[2]
if (publication) {
  for (const name of [...Object.keys(files), 'favicon.png', 'icon.png', 'social.jpg']) {
    const data = await readFile(join(publication, 'web/build', name))
    if (name !== 'index.html' && Object.hasOwn(files, name)) assert.deepEqual(data, Buffer.from(files[name]))
    files[name] = data
  }
  console.log('Проверяется клиент из web/build комплекта публикации')
}
const backend = unzipSync(await readFile('release/server.zip'))
const folder = await mkdtemp(join(tmpdir(), 'kotogarden-server-'))
const browser = await launchBrowser()
const errors = []
let api, server
try {
  for (const [key, value] of Object.entries(backend)) {
    assert.match(key, /^(?:server\/[\w-]+\.js|src\/[\w-]+\.js|docs\/DEPLOY.md|package\.json)$/)
    const path = join(folder, key)
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, value)
  }
  const { application } = await import(pathToFileURL(join(folder, 'server/http.js')))
  const env = {
    VK_DATABASE: ':memory:',
    WEB_ENABLE: '1',
    WEB_ORIGIN: 'https://test.invalid',
    WEB_YANDEX_CLIENT: 'local-client',
    WEB_VK_CLIENT: '567',
    WEB_VK_OK: '1',
    RK_MODE: 'test',
    RK_LOGIN: 'test',
    RK_TEST_PASSWORD1: 'fixture-1',
    RK_TEST_PASSWORD2: 'fixture-2',
    RK_PRICES: JSON.stringify({ golden_tray: 99 }),
  }
  const exchange = async (url) => {
    if (url === 'https://oauth.yandex.ru/token') return Response.json({ access_token: 'synthetic' })
    assert.equal(url, 'https://login.yandex.ru/info?format=json')
    return Response.json({ id: '42', client_id: env.WEB_YANDEX_CLIENT })
  }
  api = application(env, { exchange })
  server = createServer((req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname
    if (['/shop', '/terms', '/privacy', '/support'].includes(path) || path.startsWith('/api/'))
      return api.emit('request', req, res)
    const name = path === '/' ? 'index.html' : path.slice(1)
    if (!Object.hasOwn(files, name)) {
      res.writeHead(404)
      return res.end()
    }
    res.setHeader(
      'content-type',
      {
        html: 'text/html; charset=utf-8',
        js: 'text/javascript',
        css: 'text/css',
        webp: 'image/webp',
        svg: 'image/svg+xml',
        jpg: 'image/jpeg',
        png: 'image/png',
        woff2: 'font/woff2',
      }[name.split('.').pop()] || 'application/octet-stream'
    )
    res.end(files[name])
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = 'http://127.0.0.1:' + server.address().port
  const visitor = await browser.newPage({ viewport: { width: 320, height: 568 } })
  visitor.on('pageerror', (err) => errors.push(err.message))
  await visitor.goto(base + '/shop')
  for (const [route, title] of [
    ['terms', 'Условия и возвраты'],
    ['privacy', 'Обработка данных'],
    ['support', 'Поддержка'],
    ['shop', 'Магазин сайта'],
  ]) {
    await visitor.locator('nav a[href="/' + route + '"]').click()
    await visitor.waitForURL(base + '/' + route)
    assert.equal(await visitor.textContent('h1'), 'Котосад · ' + title)
    assert.ok(await visitor.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    const head = await fetch(base + '/' + route, { method: 'HEAD' })
    assert.equal(head.status, 200)
    assert.ok(Number(head.headers.get('content-length')) > 0)
  }
  await visitor.close()
  console.log('Site: GET/HEAD + anonymous navigation shop/terms/privacy/support at 320×568 OK')
  let fingerprint = '',
    sales = 0
  for (const device of ['first', 'second']) {
    const p = await browser.newPage({ viewport: { width: 320, height: 568 }, reducedMotion: 'reduce' })
    p.setDefaultTimeout(20000)
    p.on('pageerror', (err) => errors.push(err.message))
    await p.route('**/*', async (r) => {
      const url = new URL(r.request().url())
      if (url.origin === base) return r.continue()
      if (url.origin === 'https://oauth.yandex.ru' && url.pathname === '/authorize') {
        const state = url.searchParams.get('state')
        return r.fulfill({
          status: 302,
          headers: {
            location: base + '/api/web/oauth/yandex?code=synthetic&state=' + encodeURIComponent(state),
          },
        })
      }
      if (url.origin === 'https://auth.robokassa.ru' && url.pathname === '/Merchant/Index.aspx') {
        const posted = new URLSearchParams(r.request().postData())
        const { IsTest, OutSum, InvId, Shp_order } = Object.fromEntries(posted)
        assert.equal(IsTest, '1')
        assert.equal(OutSum, '99.00')
        const SignatureValue = createHash('sha256')
          .update([OutSum, InvId, env.RK_TEST_PASSWORD2, 'Shp_order=' + Shp_order].join(':'))
          .digest('hex')
        const result = await fetch(base + '/api/web/robokassa/result', {
          method: 'POST',
          body: new URLSearchParams({ OutSum, InvId, Shp_order, SignatureValue, IsTest }),
        })
        assert.equal(await result.text(), 'OK' + InvId)
        sales++
        return r.fulfill({ status: 303, headers: { location: base + '/#store' } })
      }
      errors.push(url.origin)
      return r.abort()
    })
    const click = (name) => p.click('[data-act="' + name + '"]')
    const shop = async () => {
      await p.waitForSelector('.slot')
      if (await p.isVisible('.welcome-play')) await p.click('.welcome-play')
      await p.click('#shop')
    }
    const profile = p.locator('.boutique strong').filter({ hasText: 'Профиль сайта' })
    await p.goto(base + '/')
    if (publication) {
      assert.equal(await p.title(), 'Котосад')
      assert.equal(await p.locator('meta[property="og:title"]').getAttribute('content'), 'Котосад')
      assert.equal(await p.locator('link[rel="apple-touch-icon"]').getAttribute('href'), './icon.png')
      assert.deepEqual(
        await p.evaluate(() =>
          Promise.all(
            ['favicon.png', 'icon.png', 'social.jpg'].map(async (name) => {
              const img = new Image()
              img.src = './' + name
              await img.decode()
              return [img.naturalWidth, img.naturalHeight]
            })
          )
        ),
        [
          [32, 32],
          [512, 512],
          [1200, 630],
        ]
      )
    }
    await shop()
    if (device === 'first') {
      await Promise.all([p.waitForEvent('load'), click('create')])
      env.RK_TEST_PROFILE = await p.evaluate(async () => {
        const key = localStorage.getItem('kotogarden_web_profile')
        const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key))
        return Array.from(new Uint8Array(hash), (x) => x.toString(16).padStart(2, '0')).join('')
      })
      await p.reload()
      await shop()
      await p.fill('#receipt-mail', 'test@example.invalid')
      await p.check('#receipt-consent')
      await click('gold')
      await p
        .getByText('Сохраните личный код сайта или привяжите вход перед покупкой', { exact: true })
        .waitFor()
      assert.equal(sales, 0)
      fingerprint = await profile.textContent()
      assert.match(fingerprint, /Профиль сайта · [a-f0-9]{8}/)
    }
    await click('oauth-yandex')
    await p
      .getByText(device === 'first' ? 'Вход привязан к профилю сайта' : 'Профиль сайта восстановлен', {
        exact: true,
      })
      .waitFor()
    assert.equal(await profile.textContent(), fingerprint)
    assert.equal(await p.locator('[data-act=reveal]').count(), device === 'first' ? 1 : 0)
    assert.equal(await p.locator('[data-cost]').count(), 0)
    assert.ok(await p.locator('dialog').evaluate((n) => n.scrollWidth <= n.clientWidth + 1))
    assert.equal(p.url(), base + '/')
    assert.equal(await p.locator('#profile-saved').count(), 0)
    if (device === 'first') {
      await p.fill('#receipt-mail', 'test@example.invalid')
      await p.check('#receipt-consent')
      await click('gold')
    }
    await p.getByText('Золотой лоток активен', { exact: true }).waitFor()
    assert.equal(sales, 1)
    assert.equal(await p.locator('[data-act=gold]').count(), 0)
    await p.click('.boutique summary')
    await p.getByText(/Золотой лоток · 99 ₽ · Выдано/).waitFor()
    await p.reload()
    await shop()
    assert.equal(await profile.textContent(), fingerprint)
    await Promise.all([p.waitForEvent('load'), click('logout')])
    await shop()
    await p.locator('[data-act=create]').waitFor()
    assert.equal(await profile.count(), 0)
    await p.goto(base + '/?vk_client=ok')
    await shop()
    assert.equal(await p.locator('.boutique a,[data-act=create],[data-act=oauth-yandex]').count(), 0)
    await p.close()
  }
  assert.deepEqual(errors, [])
  console.log(
    'site.zip + server.zip: guest → code → code gate → mocked link → mock ResultURL → new context → restore → reload → logout; 320×568, no checkout in portal OK'
  )
} finally {
  if (errors.length) console.error(errors)
  await browser.close()
  server?.close()
  api?.emit('close')
  await rm(folder, { recursive: true, force: true })
}
