import assert from 'node:assert/strict'
import test from 'node:test'
import { once } from 'node:events'
import { createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fresh } from '../src/game.js'
import { PRODUCT } from '../src/product.js'
import { application } from '../server/http.js'
import { createService, digest } from '../server/service.js'
import { site } from '../server/web.js'

const settings = {
  VK_DATABASE: ':memory:',
  WEB_ENABLE: '1',
  WEB_ORIGIN: 'https://test.invalid',
  WEB_YANDEX_CLIENT: 'local-client',
  WEB_VK_CLIENT: '567',
  WEB_VK_OK: '1',
}
function mock(t) {
  let time = 0,
    subject = '91',
    authorization
  const exchange = async (url, { body, headers }) => {
    if (url.endsWith('/token') || url.endsWith('oauth2/auth')) {
      assert.equal(body.get('client_id'), authorization.get('client_id'))
      assert.equal(body.get('redirect_uri'), authorization.get('redirect_uri'))
      assert.equal(
        createHash('sha256').update(body.get('code_verifier')).digest('base64url'),
        authorization.get('code_challenge')
      )
      if (url.includes('vk.com')) {
        assert.equal(body.get('device_id'), 'fixture')
        assert.equal(body.get('state'), authorization.get('state'))
      }
      return Response.json({ access_token: 'local-only', user_id: subject })
    }
    if (url.includes('login.yandex.ru')) {
      assert.equal(headers.authorization, 'OAuth local-only')
      return Response.json({
        id: subject,
        client_id: settings.WEB_YANDEX_CLIENT,
        display_name: 'Одинаковое имя',
      })
    }
    assert.equal(url, 'https://id.vk.com/oauth2/user_info')
    assert.equal(body.get('access_token'), 'local-only')
    return Response.json({ user: { user_id: subject, first_name: 'Одинаковое имя' } })
  }
  const s = createService(settings, { web: site(settings), exchange, clock: () => time })
  t.after(() => s.close())
  async function start(provider, token) {
    const { url, ticket } = s.api('oauth-start', { provider, link: !!token }, token)
    authorization = new URL(url).searchParams
    assert.equal(authorization.get('code_challenge_method'), 'S256')
    if (provider === 'ok') assert.equal(authorization.get('provider'), 'ok_ru')
    const state = authorization.get('state')
    const callback = () =>
      s.oauthCallback(provider === 'yandex' ? 'yandex' : 'vk', {
        state,
        code: 'synthetic',
        device_id: 'fixture',
      })
    await callback()
    return { callback, finish: (proof = ticket) => s.api('oauth-finish', { state, ticket: proof }, token) }
  }
  return { s, start, advance: (ms) => (time += ms), change: () => (subject = '92') }
}
test('linking uses both proofs, explicit login, and never merges on equal names or numeric subjects', async (t) => {
  const { s, start, change } = mock(t)
  const guest = { ...fresh(), coins: 352 }
  const a = s.api('web-session', { create: true, guest })
  const b = s.api('web-session', { create: true })
  assert.deepEqual(a.providers, ['yandex', 'vk', 'ok'])
  const link = await start('yandex', a.token)
  await assert.rejects(link.callback, { status: 401 })
  assert.throws(() => link.finish('not-the-issued-ticket'), { status: 401 })
  assert.equal(link.finish().linked, true)
  assert.throws(() => link.finish(), { status: 401 })
  const login = (await start('yandex')).finish()
  assert.equal(login.profileId, digest(a.key))
  assert.equal(login.profile.coins, 352)
  assert.equal(s.api('web-resume', {}, login.token).profileId, a.profileId)
  const collision = await start('yandex', b.token)
  assert.throws(() => collision.finish(), { status: 409 })
  const unrelated = await start('vk')
  assert.throws(() => unrelated.finish(), { status: 404 })
  assert.equal((await start('ok', a.token)).finish().linked, true)
  assert.equal((await start('vk')).finish().profileId, a.profileId)
  change()
  const other = await start('vk')
  assert.throws(() => other.finish(), { status: 404 })
  assert.deepEqual(s.api('web-session', { key: a.key }).profile, guest)
  assert.equal(s.api('web-session', { key: b.key }).profile, null)
})
test('logout and expiration interrupt pending links without touching the old profile', async (t) => {
  const { s, start, advance } = mock(t)
  const a = s.api('web-session', { create: true })
  const stale = await start('vk', a.token)
  advance(60001)
  assert.throws(() => stale.finish(), { status: 401 })
  const abandoned = await start('yandex', a.token)
  s.api('logout', {}, a.token)
  assert.throws(() => abandoned.finish(), { status: 401 })
  assert.throws(() => s.api('web-resume', {}, a.token), { status: 401 })
  const { token } = s.api('web-session', { key: a.key })
  assert.notEqual(a.token, token)
})
test('website shop is public, consent gates live sales, return pages only redirect', async (t) => {
  assert.throws(() => site({ ...settings, RK_MODE: 'live' }))
  const server = application({ ...settings, WEB_SUPPORT: 'Support <reserved>' })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const base = 'http://127.0.0.1:' + server.address().port
  const page = await fetch(base + '/shop')
  assert.equal(page.status, 200)
  assert.match(page.headers.get('content-security-policy'), /frame-ancestors 'none'/)
  const content = await page.text()
  assert.match(content, /Продажи сейчас закрыты/)
  assert.match(content, /Support &lt;reserved&gt;/)
  for (const name of ['success', 'fail']) {
    const r = await fetch(base + '/api/web/robokassa/' + name, {
      method: 'POST',
      redirect: 'manual',
      body: new URLSearchParams(),
    })
    assert.equal(r.status, 303)
    assert.equal(r.headers.get('location'), '/#store')
  }
  const r = await fetch(base + '/api/web/oauth/yandex?error=denied', { redirect: 'manual' })
  assert.equal(r.headers.get('location'), '/#profile-error')
})
test('Robokassa: wrong amount rejected, late test result after pause, restore, refund, repeat notification', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'kotogarden-test-'))
  const env = {
    ...settings,
    VK_DATABASE: join(dir, 'test.sqlite'),
    RK_MODE: 'test',
    RK_LOGIN: 'test',
    RK_TEST_PASSWORD1: 'fixture-1',
    RK_TEST_PASSWORD2: 'fixture-2',
    RK_PRICES: JSON.stringify({ [PRODUCT]: 99 }),
  }
  let s = createService(env, { web: site(env) })
  t.after(() => {
    s.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const first = s.api('web-session', { create: true })
  assert.deepEqual(first.state.prices, {})
  env.RK_TEST_PROFILE = first.profileId
  const options = { sku: PRODUCT, price: 99, email: 'test@example.invalid', consent: true, codeSaved: true }
  assert.throws(() => s.api('checkout', { ...options, codeSaved: false }, first.token), { status: 409 })
  const { form } = s.api('checkout', options, first.token)
  const { InvId, Shp_order } = form
  const result = (OutSum) => ({
    InvId,
    Shp_order,
    IsTest: '1',
    OutSum,
    SignatureValue: digest([OutSum, InvId, env.RK_TEST_PASSWORD2, 'Shp_order=' + Shp_order].join(':')),
  })
  s.close()
  env.RK_PAUSE_SALES = '1'
  s = createService(env, { web: site(env) })
  assert.throws(() => s.api('checkout', options, first.token))
  for (const wrong of ['98.000000', '99.000001', '99.0000000'])
    assert.throws(() => s.webResult(result(wrong)))
  const confirmed = result('99.000000')
  assert.equal(s.webResult(confirmed), 'OK' + InvId)
  const other = s.api('web-session', { key: first.key })
  assert.deepEqual(other.state.owned, [PRODUCT])
  assert.deepEqual(other.state.prices, {})
  assert.deepEqual(Object.keys(other.state.history[0]).sort(), ['created', 'price', 'sku', 'status'])
  const refund = { network: 'web', scope: 'test', item: Shp_order, tx: InvId, price: 99 }
  assert.throws(() => s.recordRefund({ ...refund, scope: 'live' }))
  s.recordRefund(refund)
  s.recordRefund(refund)
  assert.throws(() => s.webResult(confirmed))
  assert.deepEqual(s.api('state', {}, other.token).owned, [])
  assert.equal(s.api('state', {}, other.token).history[0].status, 'refunded')
  const db = new DatabaseSync(env.VK_DATABASE, { readOnly: true })
  assert.ok(!JSON.stringify(db.prepare('SELECT * FROM payments').all()).includes(options.email))
  db.close()
})

test('Публичные условия, поддержка и политика: GET и HEAD без профиля и согласия на покупки', async (t) => {
  const server = application({
    ...settings,
    WEB_SUPPORT: 'Связь <без кода>',
    WEB_PRIVACY: 'Правила & данные',
    WEB_TERMS: 'Условия игры',
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const base = 'http://127.0.0.1:' + server.address().port
  for (const [key, expected] of [
    ['terms', 'Условия игры'],
    ['privacy', 'Правила &amp; данные'],
    ['support', 'Связь &lt;без кода&gt;'],
    ['shop', 'Продажи сейчас закрыты'],
  ]) {
    const page = await fetch(base + '/' + key)
    const head = await fetch(base + '/' + key, { method: 'HEAD' })
    const contents = await page.text()
    assert.equal(page.status, 200)
    assert.equal(head.status, 200)
    assert.ok(contents.includes(expected))
    assert.equal(await head.text(), '')
    assert.equal(Number(head.headers.get('content-length')), Buffer.byteLength(contents))
    assert.equal(head.headers.get('cache-control'), 'no-store')
    assert.equal(page.headers.get('set-cookie'), null)
  }
})
