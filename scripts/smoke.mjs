import { launchBrowser } from './browser.mjs'
import { beforeFlowers } from '../test/legacy.js'
import { readFile, mkdir } from 'node:fs/promises'
import { unzipSync } from 'fflate'
import assert from 'node:assert/strict'
import { start, deal, layout, fresh, LEVELS, LEGACY_LEVELS, blocked, blockers, pick } from '../src/game.js'

const browser = await launchBrowser()
const errors = []
async function open(
  mode,
  { flat = false, viewport = { width: 1280, height: 720 }, seed = null, client = 'ok', insets = null } = {}
) {
  const page = await browser.newPage({ viewport, hasTouch: true })
  page.setDefaultTimeout(7500)
  page.on('pageerror', (e) => errors.push(mode + ' ' + e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(mode + ' ' + m.text().slice(0, 200))
  })
  if (flat)
    await page.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        return type === 'webgl2' ? null : get.call(this, type, ...args)
      }
    })
  if (seed)
    await page.addInitScript((s) => localStorage.setItem('kotogarden_v1:browser', JSON.stringify(s)), seed)
  const offline = mode === 'offline'
  const zip = offline
    ? { 'index.html': await readFile('release/Kotogarden.html') }
    : unzipSync(await readFile('release/' + mode + '.zip'))
  if (!offline) assert.ok('index.html' in zip)
  if (mode === 'vk')
    await page.addInitScript((initial) => {
      window.vkCalls = []
      window.addEventListener('message', (e) => {
        const { handler, params, type } = e.data
        if (type !== 'vk-connect') return
        window.vkCalls.push(handler)
        if (initial && handler === 'VKWebAppInit')
          window.postMessage({ type: 'VKWebAppUpdateConfig', data: { insets: initial } }, '*')
        window.postMessage(
          {
            type: handler + 'Result',
            data: { request_id: params.request_id, keys: [], first_name: 'Марина', result: true },
          },
          '*'
        )
      })
    }, insets)
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    const file = url.pathname.slice(1)
    if (mode.startsWith('yandex') && file === 'sdk.js')
      return route.fulfill({
        contentType: 'text/javascript',
        body: `
      window.calls=[]; window.events={}
      window.YaGames={init:async()=>({
        on:(k,fn)=>window.events[k]=fn,
        features:{LoadingAPI:{ready:()=>calls.push('ready')},GameplayAPI:{start:()=>calls.push('start'),stop:()=>calls.push('stop')}},
        auth:{openAuthDialog:async()=>{if(window.cancelLogin)throw new Error('Cancel');localStorage.auth='true'}},
        getPlayer:async()=>({getUniqueID:()=>localStorage.auth?'123':'guest',getName:()=>'Кира',
          isAuthorized:()=>!!localStorage.auth,
          getData:async()=>localStorage.auth?window.account||{}:{},
          setData:async(data)=>{if(localStorage.auth)window.saved=data.kotogarden_v2; calls.push('save')}}),
        getPayments:async()=>{calls.push('payments');return {
          getCatalog:async()=>[{id:'golden_tray',price:'75 ЯН'}],
          getPurchases:async()=>localStorage.owned?[{productID:'golden_tray'}]:[],
          purchase:async({id})=>{localStorage.owned='yes';return {productID:id}}
        }},
        adv:{showRewardedVideo:({callbacks:c})=>{if(window.earn)c.onRewarded();c.onClose()}}
      })}
    `,
      })
    if (url.hostname === 'test.invalid' && zip[file])
      return route.fulfill({
        body: Buffer.from(zip[file]),
        contentType: {
          html: 'text/html; charset=utf-8',
          js: 'text/javascript',
          css: 'text/css',
          webp: 'image/webp',
          woff2: 'font/woff2',
          svg: 'image/svg+xml',
        }[file.split('.').pop()],
      })
    errors.push('Unexpected request: ' + url.href.slice(0, 150))
    return route.abort()
  })
  await page.goto('https://test.invalid/index.html?vk_user_id=23&vk_client=' + client)
  await page.waitForSelector('#game')
  assert.equal(await page.locator('canvas').getAttribute('data-mode'), flat ? 'canvas' : 'webgl')
  await page.waitForTimeout(500)
  return page
}
async function checkCompact(
  page,
  sizes = [
    [360, 600],
    [320, 568],
    [568, 320],
    [510, 280],
    [360, 360],
  ]
) {
  const viewport = page.viewportSize()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const [index, [width, height, insets]] of sizes.entries()) {
    await page.setViewportSize({ width, height })
    // Init: UpdateConfig. Поворот и сброс в ноль проверяем отдельным событием UpdateInsets.
    if (insets && index > 0) {
      await page.evaluate(
        (insets) => window.postMessage({ type: 'VKWebAppUpdateInsets', data: { insets } }, '*'),
        insets
      )
      await page.waitForFunction(
        (insets) =>
          Object.entries(insets).every(
            ([side, n]) => document.documentElement.style.getPropertyValue('--inset-' + side) === n + 'px'
          ),
        insets
      )
    }
    const problems = await page.evaluate(
      async ({ top, right, bottom, left }) => {
        await document.fonts.ready
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
        const issues = []
        const box = (selector) => document.querySelector(selector).getBoundingClientRect()
        if (box('#effects').x || box('#effects').y) issues.push('animation offset')
        const regions = [
          '#heading',
          '#tip',
          '#stage',
          '#tray',
          '#shop',
          '#map',
          '#settings',
          '#sound',
          '.tools',
        ]
        for (const [i, name] of regions.entries()) {
          const a = box(name)
          if (a.x < left || a.y < top || a.right > innerWidth - right || a.bottom > innerHeight - bottom)
            issues.push('offscreen: ' + name)
          for (const other of regions.slice(i + 1)) {
            const b = box(other)
            if (a.right > b.x && b.right > a.x && a.bottom > b.y && b.bottom > a.y)
              issues.push(name + ' overlaps ' + other)
          }
        }
        for (const label of document.querySelectorAll('.tools b')) {
          const bounds = label.getBoundingClientRect()
          const control = label.parentElement.getBoundingClientRect()
          if (
            bounds.height > parseFloat(getComputedStyle(label).lineHeight) + 1 ||
            bounds.x < control.x ||
            bounds.right > control.right
          )
            issues.push('wrapped or clipped: ' + label.textContent)
        }
        const range = document.createRange()
        range.selectNodeContents(document.querySelector('#tip'))
        if (range.getBoundingClientRect().bottom > box('#stage').top) issues.push('tip overlaps board')
        range.selectNodeContents(document.querySelector('#coins'))
        const amount = range.getBoundingClientRect()
        if (amount.left < box('.wallet span').right - 1 || amount.right > box('.wallet i').left + 1)
          issues.push('coins obscured')
        for (const button of document.querySelectorAll(
          '.targets button[aria-disabled=false]:not([hidden]), .tools button, #map, #shop'
        )) {
          const { x, y, width, height } = button.getBoundingClientRect()
          if (!button.contains(document.elementFromPoint(x + width / 2, y + height / 2)))
            issues.push('blocked: ' + button.ariaLabel)
        }
        if (document.getAnimations().some((a) => a.effect.target.closest('#air,.targets,#effects')))
          issues.push('unexpected motion')
        return issues
      },
      insets ?? { top: 0, right: 0, bottom: 0, left: 0 }
    )
    assert.deepEqual(
      problems,
      [],
      (await page.textContent('#level')) + ' ' + width + 'x' + height + ': ' + problems.join(', ')
    )
    if (insets) {
      await page.tap('#settings')
      const { x, y, width: w, height: h } = await page.locator('dialog').boundingBox()
      assert.ok(
        x >= insets.left &&
          y >= insets.top &&
          x + w <= width - insets.right &&
          y + h <= height - insets.bottom,
        'settings outside safe area ' + width + 'x' + height
      )
      await page.tap('dialog .close')
    }
  }
  await page.setViewportSize(viewport)
  await page.emulateMedia({ reducedMotion: null })
}

const act = (name) => '[data-act="' + name + '"]'
const tiles = '.targets button'

async function checkGoals() {
  const seed = { ...fresh(), stars: [3] }
  const p = await open('web', { seed, flat: true, viewport: { width: 360, height: 600 } })
  await p.emulateMedia({ reducedMotion: 'reduce' })
  const storageBefore = await p.evaluate(() => JSON.stringify(localStorage))
  const heading = p.locator('#heading')
  await heading.focus()
  await p.keyboard.press('Enter')
  assert.equal(await p.textContent('#modal-title'), 'Цели уровня')
  assert.match(await p.textContent('.level-goals'), /Очистить поле/)
  await p.keyboard.press('Escape')
  assert.equal(await p.evaluate(() => document.activeElement.id), 'heading')
  await p.tap('#heading')
  await p.tap(act('hint'))
  assert.equal(await p.locator('dialog[open]').count(), 0)
  assert.equal(await p.locator('.targets .suggested[aria-disabled=false]').count(), 3)
  assert.equal(await p.locator('.targets .suggested:focus').count(), 1)
  assert.match(await p.locator('.targets .suggested').first().getAttribute('aria-description'), /подсказки/)
  assert.equal(
    await p
      .locator('.targets .suggested')
      .first()
      .evaluate((btn) => btn.getAnimations().length),
    0
  )
  assert.equal(await p.evaluate(() => JSON.stringify(localStorage)), storageBefore)
  await p.keyboard.press('Enter')
  assert.equal(await p.locator('.filled').count(), 1)
  assert.equal(await p.locator('.targets .suggested').count(), 2)

  await p.tap('#map')
  await p.tap(act('1'))
  assert.equal(await p.evaluate(() => document.activeElement.id), 'modal-title')
  await p.tap(act('map'))
  assert.equal(await p.evaluate(() => document.activeElement.dataset.act), '1')
  await p.tap(act('2'))
  assert.equal(await p.evaluate(() => document.activeElement.id), 'modal-title')
  assert.match(await p.textContent('.goal-context'), /^Уровень 2/)
  assert.equal(await p.textContent('#level'), 'Уровень 1')
  assert.equal(await p.locator('.filled').count(), 1)
  await p.tap(act('map'))
  assert.equal(await p.evaluate(() => document.activeElement.dataset.act), '2')
  await p.tap(act('2'))
  await p.tap(act('begin'))
  assert.equal(await p.textContent('#modal-title'), 'Перейти на уровень 2?')
  await p.tap(act('no'))
  assert.equal(await p.locator('.filled').count(), 1)
  await p.tap('#undo')
  assert.equal(await p.locator('.filled').count(), 0)
  assert.equal(await p.locator('.targets .suggested').count(), 0)
  await p.tap('#map')
  await p.tap(act('2'))
  await p.tap(act('begin'))
  assert.equal(await p.textContent('#level'), 'Уровень 2')
  await p.close()

  const n = await open('web', {
    seed: { ...fresh(), stars: Array(499).fill(3), run: start(500) },
    flat: true,
    viewport: { width: 320, height: 320 },
  })
  await n.emulateMedia({ reducedMotion: 'reduce' })
  await n.locator('#heading').focus()
  await n.keyboard.press('Enter')
  const box = await n.locator('#modal').boundingBox()
  assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= 320 && box.y + box.height <= 320)
  assert.match(await n.textContent('.level-goals'), /Заказ кота.*Собрать букет/)
  assert.ok(await n.locator('#modal').evaluate((el) => el.scrollWidth <= el.clientWidth))

  assert.equal(await n.locator(act('hint')).count(), 0)
  assert.match(await n.textContent('.goal-no-match'), /не собрать тройку/)
  await n.locator('.goal-guide summary').press('Space')
  assert.equal(await n.locator('.goal-guide[open]').count(), 1)
  assert.match(await n.textContent('.goal-guide'), /Грядки.*Печати/)
  assert.ok(await n.locator('#modal').evaluate((el) => el.scrollHeight > el.clientHeight))
  await n.locator(act('resume')).scrollIntoViewIfNeeded()
  assert.ok(await n.locator('#modal').evaluate((el) => el.scrollTop > 0))
  await n.tap(act('resume'))
  assert.equal(await n.evaluate(() => document.activeElement.id), 'heading')
  await n.close()
}

async function checkGlade() {
  const load = (p, key = 'browser') =>
    p.evaluate((id) => JSON.parse(localStorage.getItem('kotogarden_v2:' + id)), key)
  const fits = async (p) =>
    assert.ok(
      await p
        .locator('#modal')
        .evaluate((d) => d.scrollWidth === d.clientWidth && d.scrollHeight === d.clientHeight)
    )
  const seed = { ...fresh(), stars: Array(14).fill(2), run: start(15), flowers: [5] }
  const cells = layout(15)
  const route = deal(seed.run, cells)
  for (const id of route.slice(0, -1)) assert.ok(pick(seed.run, cells, id))
  const p = await open('web', { seed, flat: true, viewport: { width: 320, height: 568 } })
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.tap('#map')
  await fits(p)
  await p.tap(act('glade'))
  await fits(p)
  assert.equal(await p.locator('.glade-options button:disabled').count(), 3)
  assert.match(await p.textContent('.glade-note'), /уровень 15/)
  await p.tap(act('back'))
  await p.keyboard.press('Escape')
  await p.locator(tiles).nth(route.at(-1)).tap()
  await p.waitForSelector(act('glade'))
  assert.match(await p.textContent(act('glade')), /Букет главы/)
  const win = await load(p)
  await p.tap(act('glade'))
  assert.equal(await p.locator('.glade-flowers use').count(), 1)
  await p.tap(act('place-f'))
  const placed = await load(p)
  assert.deepEqual(placed, { ...win, glade: 'f', updated: placed.updated })
  assert.equal(await p.locator('.glade-options button:disabled').count(), 2)
  assert.equal(await p.locator('.glade-bird').evaluate((el) => el.getAnimations().length), 0)
  await p.tap(act('place-f'))
  assert.deepEqual(await load(p), placed)
  await p.keyboard.press('Escape')
  assert.equal(await p.evaluate(() => document.activeElement.dataset.act), 'glade')
  await p.tap(act('next'))
  assert.equal(await p.textContent('#level'), 'Уровень 16')
  await p.reload()
  await p.tap('#map')
  await p.tap(act('glade'))
  assert.equal(await p.locator('.installed').getAttribute('data-act'), 'place-f')
  assert.match(await p.textContent('.glade-note'), /уровень 30/)
  await p.close()

  const all = { ...fresh(), stars: Array(500).fill(3), run: start(500), theme: 2, hideEffect: true }
  const d = await open('web', { seed: all })
  await d.click('#map')
  await d.click(act('daily'))
  const day = await load(d)
  assert.deepEqual(day.savedCampaign, all.run)
  await d.click('#map')
  await d.click(act('chapter-32'))
  await d.locator(act('glade')).press('Enter')
  assert.equal(await d.evaluate(() => document.activeElement.id), 'modal-title')
  assert.equal(await d.locator('.glade-flowers use').count(), 34)
  await fits(d)
  // Смотрим Web Animations в том же событии, не завися от скорости машины.
  for (const [id, target] of [
    ['b', 'cat'],
    ['f', 'bird'],
    ['l', 'light'],
  ]) {
    const active = await d.locator(act('place-' + id)).evaluate((button, target) => {
      button.click()
      button.click()
      return document
        .querySelector('.glade-' + target)
        .getAnimations()
        .map((a) => a.effect.getTiming().duration)
    }, target)
    assert.equal(active.length, 1)
    assert.ok(active[0] > 0 && active[0] <= 1000)
  }
  const saved = await load(d)
  assert.deepEqual(saved, { ...day, glade: 'bfl', updated: saved.updated })
  await d.emulateMedia({ reducedMotion: 'reduce' })
  await d.waitForFunction(
    () => !document.querySelector('.glade-scene').getAnimations({ subtree: true }).length
  )
  await d.screenshot({ path: 'release/screens/glade.png' })
  await d.setViewportSize({ width: 568, height: 320 })
  await fits(d)
  await d.screenshot({ path: 'release/screens/glade-compact.png' })
  for (const [width, height, inset] of [
    [500, 320, 44],
    [320, 568, 32],
    [410, 896, 44],
    [428, 926, 48],
    [568, 320, 0],
  ]) {
    await d.setViewportSize({ width, height })
    await d.evaluate((n) => {
      for (const side of ['left', 'right'])
        document.documentElement.style.setProperty('--inset-' + side, n + 'px')
    }, inset)
    await fits(d)
    assert.ok(
      await d
        .locator('.glade-options button')
        .evaluateAll((buttons) => buttons.every((button) => button.scrollWidth <= button.clientWidth))
    )
  }
  await d.keyboard.press('Escape')
  assert.equal(await d.locator('.chapter-pin.current').getAttribute('data-act'), 'chapter-32')
  await d.tap(act('daily'))
  assert.deepEqual((await load(d)).run, all.run)
  await d.close()
}

async function checkGladeProfiles() {
  const guest = { ...fresh(), stars: Array(15).fill(1), glade: 'b' }
  const owner = { ...fresh(), stars: Array(30).fill(2), glade: 'f', sound: false, coins: 73 }
  const p = await open('yandex-ads', { flat: true })
  await p.evaluate((s) => localStorage.setItem('kotogarden_v2:ya_guest', JSON.stringify(s)), guest)
  await p.reload()
  await p.click('#map')
  await p.click(act('glade'))
  assert.equal(await p.locator('.installed').getAttribute('data-act'), 'place-b')
  await p.click(act('back'))
  await p.click(act('close'))
  await p.evaluate((s) => {
    window.account = { kotogarden_v2: s }
  }, owner)
  await p.click('#settings')
  await p.click(act('login'))
  await p.click('#map')
  await p.click(act('glade'))
  assert.equal(await p.locator('.installed').getAttribute('data-act'), 'place-f')
  await p.locator(act('place-l')).press('Space')
  await p.waitForFunction(() => window.saved?.glade === 'fl')
  const updated = await p.evaluate(() => window.saved)
  assert.deepEqual(updated, { ...owner, glade: 'fl', updated: updated.updated })
  assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage.getItem('kotogarden_v2:ya_guest'))), guest)
  assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage.getItem('kotogarden_v2:ya_123'))), updated)
  await p.close()

  for (const mode of ['offline', 'yandex-ads']) {
    const q = await open(mode, { seed: owner, flat: true })
    if (mode === 'yandex-ads') {
      await q.evaluate((s) => {
        localStorage.setItem('kotogarden_v2:ya_123', JSON.stringify(s))
        localStorage.auth = 'true'
      }, owner)
      await q.reload()
    }
    await q.click('#map')
    await q.click(act('glade'))
    await q.evaluate(() => {
      Storage.prototype.setItem = () => {
        throw new DOMException('Full', 'QuotaExceededError')
      }
      Object.defineProperty(window, 'saved', {
        set: () => {
          throw new Error('SDK unavailable')
        },
      })
    })
    await q.click(act('place-b'))
    if (mode === 'offline') {
      assert.match(await q.textContent('.glade-note'), /Сохранение недоступно/)
      assert.equal(await q.locator('.installed').getAttribute('data-act'), 'place-f')
    } else {
      assert.match(await q.textContent('.glade-note'), /не подтверждена/)
      assert.deepEqual(
        await q.evaluate(() => JSON.parse(localStorage.getItem('kotogarden_v2:ya_123'))),
        owner
      )
    }
    assert.deepEqual(await q.evaluate(() => JSON.parse(localStorage.getItem('kotogarden_v1:browser'))), owner)
    await q.close()
  }
}

async function checkBouquetTrail() {
  const seed = {
    ...fresh(),
    stars: Array(15).fill(3),
    flowers: [5, 7, 8, 10, 11, 13, 14],
    run: start(16),
  }
  const p = await open('web', { seed, flat: true, viewport: { width: 320, height: 568 } })
  const play = (ids) =>
    p.evaluate((ids) => {
      const buttons = document.querySelectorAll('.targets button')
      for (const id of ids) buttons[id].click()
      return !!document.querySelector('.harvest')?.getAnimations().length
    }, ids)
  await play(deal(seed.run, layout(16)).slice(0, 1))
  await p.tap('#map')
  await p.tap(act('daily'))
  await p.tap('#map')
  await p.tap(act('prev'))
  assert.equal(await p.locator(act('trail')).count(), 0)
  await p.tap(act('daily'))
  for (const confirm of ['no', 'yes']) {
    await p.tap('#map')
    await p.tap(act('prev'))
    assert.equal(await p.locator('.level .missed').count(), 2)
    assert.equal(await p.locator('.level .earned').count(), 7)
    assert.ok(await p.locator('#modal').evaluate((el) => el.scrollHeight <= el.clientHeight))
    assert.match(await p.textContent(act('trail')), /уровень 4$/)
    await p.tap(act('trail'))
    await p.tap(act(confirm))
    if (confirm === 'no') {
      assert.equal(await p.textContent('#level'), 'Уровень 16')
      assert.equal(await p.locator('.filled').count(), 1)
    }
  }
  assert.equal(await p.textContent('#level'), 'Уровень 4')
  const path = deal(start(4), layout(4))
  assert.equal(await play(path.slice(0, 2)), true)
  assert.match(await p.textContent('#tip'), /1\/2 до 3-й/)
  await p.waitForSelector('.harvest', { state: 'detached' })
  await p.emulateMedia({ reducedMotion: 'reduce' })
  assert.equal(await play(path.slice(2)), false)
  await p.waitForSelector(act('trail'))
  assert.match(await p.textContent(act('trail')), /уровень 15$/)
  await p.tap(act('trail'))
  assert.equal(await p.textContent('#level'), 'Уровень 15')
  assert.match(await p.textContent('#tip'), /0\/2 до 3-й/)
  assert.equal(await p.locator('#tip .target').count(), 0)
  assert.equal(await play(deal(start(15), layout(15))), false)
  await p.waitForSelector('.full-bloom')
  assert.equal(await p.locator(act('trail')).count(), 0)
  assert.equal(await p.textContent('#coins'), '100')
  assert.equal(await p.getAttribute('#undo', 'aria-label'), 'Отмена · 5')
  await p.close()
}

async function checkNewTerrain(level, kind) {
  const seed = { ...fresh(), stars: Array(level - 1).fill(3), run: start(level) }
  const route = deal(seed.run, layout(level))
  const p = await open('web', { seed, flat: kind === 'soil', viewport: { width: 360, height: 600 } })
  await p.screenshot({ path: 'release/screens/terrain-' + level + '.png' })
  const simulation = structuredClone(seed.run)
  const cells = layout(level)
  const play = (ids) =>
    p.evaluate((ids) => {
      const tiles = document.querySelectorAll('.targets button')
      for (const id of ids) tiles[id].click()
    }, ids)
  let pair
  for (const id of route) {
    const barrier = cells.findIndex(
      (_, i) =>
        blocked(simulation, cells, i) === kind && blockers(simulation, cells, i, kind).join() === '' + id
    )
    if (barrier >= 0) {
      pair = [barrier, id]
      break
    }
    await play([id])
    assert.ok(pick(simulation, cells, id))
  }
  assert.ok(pair)
  const [barrier, prerequisite] = pair
  const tile = p.locator(tiles).nth(barrier)
  const key = p.locator(tiles).nth(prerequisite)
  assert.equal(await tile.getAttribute('tabindex'), '-1')
  assert.match(
    await key.getAttribute('aria-description'),
    kind === 'soil' ? /соседей грядки/ : /Открывает печать/
  )
  await p.keyboard.press('Tab')
  await key.focus()
  assert.equal(await tile.evaluate((e) => e.classList.contains('clue')), true)
  const prior = await p.locator('.filled').count()
  const tap = async () => {
    await tile.tap({ force: true })
    assert.equal(await p.locator('.filled').count(), prior)
    assert.equal(await key.evaluate((e) => e.classList.contains('clue')), true)
  }
  const inspectReveal = (hold) =>
    key.evaluate(
      (button, { barrier, hold }) => {
        // Читаем анимации в самом клике, после обработчика игры.
        button.addEventListener(
          'click',
          () => {
            const current = document.querySelectorAll('.targets button')[barrier].getAnimations()
            button.dataset.revealCount = current.length
            if (hold) {
              window.previousReveal = current[0]
              window.previousReveal?.pause()
            }
          },
          { once: true }
        )
      },
      { barrier, hold }
    )
  await tap()
  await inspectReveal(true)
  await key.tap()
  assert.equal(await tile.getAttribute('aria-disabled'), 'false')
  const previous = await p.evaluateHandle(() => window.previousReveal)
  assert.equal(await previous.evaluate((animation) => animation?.playState), 'paused')
  await p.tap('#undo')
  assert.equal(await tile.getAttribute('aria-disabled'), 'true')
  assert.equal(await previous.evaluate((animation) => animation.playState), 'idle', 'undo interrupts reveal')
  await previous.dispose()
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.waitForFunction(() => matchMedia('(prefers-reduced-motion: reduce)').matches, undefined, {
    polling: 50,
  })
  await tap()
  await inspectReveal(false)
  await key.tap()
  assert.equal(await tile.getAttribute('aria-disabled'), 'false')
  assert.equal(await key.getAttribute('data-reveal-count'), '0')
  assert.equal(await tile.evaluate((e) => e.getAnimations().length), 0)
  await p.close()
}

try {
  await mkdir('release/screens', { recursive: true })
  const page = await open('offline')
  await page.screenshot({ path: 'release/screens/desktop.png' })
  const order = deal(start(1), layout(1))
  const tap = async (i) => page.locator(tiles).nth(order[i]).tap()
  await tap(0)
  assert.equal(await page.locator('.filled').count(), 1)
  await page.reload()
  await page.waitForSelector('#game')
  assert.equal(await page.locator('.filled').count(), 1)
  await page.tap('#undo')
  assert.equal(await page.locator('.filled').count(), 0)
  await page.tap('#settings')
  await page.tap(act('restart'))
  await page.tap(act('yes'))
  for (let i = 0; i < order.length; i++) await tap(i)
  await page.waitForSelector(act('next'))
  assert.equal(await page.textContent('#score'), '13 / 13')
  assert.equal(await page.textContent('#coins'), '130')
  await page.waitForTimeout(720)
  await page.screenshot({ path: 'release/screens/win.png' })
  await page.tap(act('next'))
  assert.equal(await page.textContent('#level'), 'Уровень 2')
  await page.tap('#magic')
  assert.match(await page.textContent('#score'), /^1 /)
  await page.tap('#shuffle')
  await page.tap('#map')
  await page.screenshot({ path: 'release/screens/garden.png' })
  await page.tap(act('daily'))
  assert.equal(await page.textContent('#level'), 'Задание дня')
  await checkCompact(page)
  await page.tap('#map')
  await page.tap(act('daily'))
  assert.equal(await page.textContent('#level'), 'Уровень 2')
  assert.match(await page.textContent('#score'), /^1 /)
  await page.close()
  console.log('Offline: reload, undo, victory, next level, daily and return OK')
  const legacy = await open('web', { seed: beforeFlowers, flat: true })
  assert.equal(await legacy.textContent('#level'), 'Уровень 4')
  assert.equal(await legacy.textContent('#coins'), '237')
  assert.equal(await legacy.locator('.filled').count(), 1)
  await legacy.tap('#undo')
  assert.equal(await legacy.locator('.filled').count(), 3)
  assert.equal(await legacy.locator('.targets .bud').count(), 0)
  await legacy.tap('#settings')
  await legacy.tap(act('restart'))
  await legacy.tap(act('yes'))
  assert.match(await legacy.textContent('#tip'), /Цветки/)
  await checkCompact(legacy)
  assert.equal(await legacy.textContent('#coins'), '237')
  await legacy.close()
  console.log('Legacy 1.0: progress, undo and fresh bloom rules after restart OK')
  await checkGoals()
  console.log('Level goals: preview, safe hint, keyboard, touch and compact reduced motion OK')
  await checkGlade()
  await checkGladeProfiles()
  console.log('Glade: chapter reward, three choices, motion, daily, reload, guest/login and storage error OK')
  await checkBouquetTrail()
  await checkNewTerrain(181, 'soil')
  await checkNewTerrain(196, 'seal')
  console.log('Expansion: soil, seals, dependency hints, undo and reduced motion OK')
  console.log('Bouquet trail: daily, cancel, replay, flower flight, reduced motion and chapter completion OK')
  const web = await open('web', { viewport: { width: 390, height: 844 } })
  await web.screenshot({ path: 'release/screens/mobile.png' })
  await web.tap('#shop')
  assert.equal(await web.locator(act('gold')).count(), 0)
  await web.tap(act('magic'))
  assert.equal(await web.textContent('#coins'), '50')
  await web.screenshot({ path: 'release/screens/shop.png' })
  await web.tap(act('back'))
  await web.tap('#magic')
  await web.close()
  const lose = await open('web', { flat: true })
  for (const name of ['Клубника', 'Виноград', 'Лимон', 'Черника', 'Яблоко', 'Морковь', 'Клубника']) {
    await lose
      .locator(tiles + '[aria-label="' + name + '"][aria-disabled=false]:visible')
      .first()
      .click()
  }
  await lose.waitForSelector(act('again'))
  await lose.click(act('undo'))
  assert.equal(await lose.locator('.filled').count(), 6)
  await lose.click('#magic')
  assert.equal(await lose.locator('.filled').count(), 5)
  await lose.close()
  console.log('Web: mobile, store, Canvas fallback, full tray and recovery OK')
  for (const mode of ['yandex', 'yandex-ads', 'vk']) {
    const p = await open(mode, { flat: true })
    if (mode !== 'vk') {
      const calls = await p.evaluate(() => window.calls)
      assert.ok(calls.includes('ready') && calls.includes('start'))
      assert.equal(calls.includes('payments'), mode === 'yandex')
      await p.evaluate(() => window.events.game_api_pause())
      assert.ok(await p.locator('#game').evaluate((el) => el.inert))
      await p.evaluate(() => window.events.game_api_resume())
      await p.click(tiles + '[aria-disabled=false]:visible')
      await p.click('#settings')
      await p.evaluate(() => (window.cancelLogin = true))
      await p.click(act('login'))
      await p.waitForSelector('dialog', { state: 'hidden' })
      assert.equal(await p.locator('.filled').count(), 1)
      await p.click('#settings')
      await p.evaluate(
        (account) => {
          window.cancelLogin = false
          window.account = account
        },
        mode === 'yandex' ? {} : { kotogarden_v1: { ...fresh(), stars: [3], run: start(2) } }
      )
      await p.click(act('login'))
      await p.waitForSelector('dialog', { state: 'hidden' })
      assert.equal(await p.textContent('#level'), mode === 'yandex' ? 'Уровень 1' : 'Уровень 2')
      assert.equal(await p.locator('.filled').count(), mode === 'yandex' ? 1 : 0)
      await p.click('#settings')
      assert.match(await p.textContent('#account'), /Кира/)
      await p.click(act('resume'))
      await p.click('#shop')
      await p.click(act('ad'))
      assert.equal(await p.textContent('#coins'), '100')
      await p.evaluate(() => (window.earn = true))
      await p.click(act('ad'))
      await p.waitForFunction(() => window.saved?.coins === 140)
      assert.equal(await p.evaluate(() => window.calls.includes('payments')), mode === 'yandex')
    } else {
      await p.click('#settings')
      assert.match(await p.textContent('#account'), /Одноклассники/)
      await p.click(act('login'))
      await p.click('#settings')
      assert.match(await p.textContent('#account'), /Марина/)
      await p.click(act('resume'))
      await p.click('#shop')
      await p.click(act('ad'))
      await p.waitForFunction(() => window.vkCalls.includes('VKWebAppStorageSet'))
      const calls = await p.evaluate(() => window.vkCalls)
      for (const method of ['Init', 'StorageGet', 'StorageSet', 'CheckNativeAds', 'ShowNativeAds'])
        assert.ok(calls.includes('VKWebApp' + method), method)
    }
    assert.equal(await p.textContent('#coins'), '140')
    if (mode === 'yandex') {
      await p.click(act('gold'))
      assert.equal(await p.locator('.slot').count(), 8)
      await p.reload()
      await p.waitForSelector('.slot')
      assert.equal(await p.locator('.slot').count(), 8)
    } else assert.equal(await p.locator(act('gold')).count(), 0)
    await p.close()
    console.log(mode + ' archive with mocked platform OK')
  }
  const portrait = { top: 44, right: 0, bottom: 34, left: 0 }
  const vk = await open('vk', {
    flat: true,
    client: 'vk',
    viewport: { width: 360, height: 600 },
    insets: portrait,
  })
  await checkCompact(vk, [
    [360, 600, portrait],
    [568, 320, { top: 0, right: 44, bottom: 21, left: 44 }],
    [640, 360, { top: 0, right: 0, bottom: 21, left: 44 }],
    [320, 568, portrait],
    [360, 600, { top: 0, right: 0, bottom: 0, left: 0 }],
  ])
  console.log('VK: UpdateConfig on launch, UpdateInsets on rotation and reset, settings OK')
  await vk.click('#settings')
  assert.match(await vk.textContent('#account'), /ВКонтакте/)
  await vk.close()
  for (const n of [46, 95, LEGACY_LEVELS, 495, LEVELS]) {
    const seed = { ...fresh(), stars: Array(n - 1).fill(3), run: start(n), coins: n === LEVELS ? 99999 : 100 }
    const p = await open('web', { seed, flat: false })
    assert.equal(await p.textContent('#level'), 'Уровень ' + n)
    await p.screenshot({ path: 'release/screens/level-' + n + '.png' })
    if ([95, LEGACY_LEVELS, 495, LEVELS].includes(n)) await checkCompact(p)
    if (n === 46) {
      await p.click('#settings')
      await p.click(act('theme'))
      assert.equal(await p.locator('.season-choice:disabled').count(), 2)
      await p.click('.season-choice[data-act="0"]')
      assert.equal(await p.locator('body').getAttribute('data-season'), '0')
    }
    if (n === LEGACY_LEVELS || n === LEVELS) {
      const buds = n === LEGACY_LEVELS ? /0\/4 до 5-й тройки/ : /0\/5 до 6-й тройки/
      assert.match(await p.textContent('#tip'), buds)
      assert.equal(await p.locator('#tip .target').count(), 1)
      const ids = deal(seed.run, layout(n))
      await p.locator(tiles).nth(ids[0]).tap()
      if (n === LEGACY_LEVELS) assert.equal(await p.locator('[data-mark=lock]:visible').count(), 0)
      await p.evaluate((ids) => {
        const buttons = document.querySelectorAll('.targets button')
        for (const id of ids) buttons[id].click()
      }, ids.slice(1))
      assert.equal(await p.locator(tiles + ':visible').count(), 0)
      await p.waitForSelector(act('next'), { timeout: 20000 })
      assert.equal(await p.textContent('#modal-title'), n === LEGACY_LEVELS ? 'Урожай собран' : 'Сад собран')
      await p.click(act('next'))
      if (n === LEGACY_LEVELS) {
        assert.equal(await p.textContent('#level'), 'Уровень 181')
        await p.reload()
        await p.waitForSelector('#game')
        assert.equal(await p.textContent('#level'), 'Уровень 181')
        await p.click('#map')
        assert.match(await p.textContent('.grove'), /13 \/ 34/)
        await p.click(act('area-2'))
        assert.match(await p.textContent('.grove'), /24 \/ 34/)
        await p.click(act('chapter-33'))
        assert.equal(await p.locator('.level:disabled').count(), 5)
      } else {
        assert.equal(await p.locator('.level:enabled').count(), 5)
        assert.equal(await p.locator('.album .off').count(), 0)
      }
    }
    await p.close()
  }
  console.log('Compact layouts: early, mid, final and daily levels in reduced motion OK')
  console.log('Both VK clients, seasons, locks and campaign finale OK')
  assert.deepEqual(errors, [])
} finally {
  if (errors.length) console.error(errors)
  await browser.close()
}
