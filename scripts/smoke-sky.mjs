import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { launchBrowser } from './browser.mjs'
import { deal, fresh, layout, start, timeLimit } from '../src/game.js'

const browser = await launchBrowser()
const errors = []
try {
  const p = await browser.newPage({ hasTouch: true, viewport: { width: 390, height: 844 }, offline: true })
  p.setDefaultTimeout(10000)
  p.on('pageerror', (error) => errors.push(error.message))
  const key = 'kotogarden_v2:browser'
  const state = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), key)
  const open = async (level, sky) => {
    const run = start(level)
    if (sky) run.sky = sky
    if (timeLimit(run)) run.timeLeft = timeLimit(run) - 15000
    await p.evaluate(
      ([key, s]) => localStorage.setItem(key, JSON.stringify(s)),
      [key, { ...fresh(), stars: Array(level - 1).fill(3), run }]
    )
    await p.reload()
    await p.tap('.welcome-play')
    assert.equal(await p.textContent('#level'), 'Уровень ' + level)
    return deal(run, layout(level))
  }
  await p.goto(pathToFileURL(resolve('release/Kotogarden.html')).href)
  await p.waitForSelector('.welcome-play')
  const click = (ids) =>
    p.evaluate((ids) => {
      const tiles = document.querySelectorAll('.targets button')
      for (const id of ids) tiles[id].click()
    }, ids)
  const route = await open(1)
  await click(route.slice(0, 3))
  const gift = p.locator('#sky-drop')
  assert.equal(await gift.getAttribute('data-drop'), 'star')
  await p.tap('#settings')
  assert.match(await p.innerText('.audio-options'), /Утро в корзинке/)
  assert.ok(await p.locator('#game').evaluate((el) => el.hasAttribute('data-sky-paused')))
  await p.tap('[data-act=resume]')
  await gift.press('Enter')
  assert.equal(await gift.isVisible(), false)
  assert.equal(await p.evaluate(() => document.activeElement.id), 'heading')
  await p.reload()
  await p.tap('.welcome-play')
  assert.equal((await state()).run.sky.star, true)
  await click(route.slice(3, 9))
  assert.equal(await gift.getAttribute('data-drop'), 'bloom')
  await gift.tap()
  await p.waitForSelector('.sky-burst', { state: 'attached' })
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await p.waitForSelector('.sky-burst', { state: 'detached' })
  await click(route.slice(9))
  await p.waitForSelector('[data-act=next]')
  assert.equal(await p.innerText('#coins'), '135')
  assert.match(await p.innerText('#modal'), /5 монет за пойманную/)
  await p.tap('[data-act=replay]')
  await click(route.slice(0, 3))
  const firstFlower = await gift.locator('.sky-orb').elementHandle()
  assert.equal(await gift.getAttribute('data-drop'), 'bloom')
  await click(route.slice(3, 9))
  assert.equal(await firstFlower.evaluate((el) => el.isConnected), false)
  assert.equal(await gift.getAttribute('data-drop'), 'bloom')
  await open(1)
  await p.tap('#magic')
  assert.equal(await gift.getAttribute('data-drop'), 'star')
  assert.equal((await state()).boosters.magic, 2)
  const third = await open(3)
  for (const id of third) {
    await click([id])
    if (await p.locator('[data-burr]').count()) break
  }
  const burr = p.locator('[data-burr]')
  await burr.waitFor()
  const prev = await state()
  await burr.press('Enter')
  assert.equal(await burr.count(), 0)
  const next = await state()
  assert.deepEqual(next.run.board, prev.run.board)
  assert.deepEqual(next.run.tray, prev.run.tray)
  assert.deepEqual(next.boosters, prev.boosters)
  assert.equal(await p.locator('.sky-burst').count(), 0)
  await open(11, { peak: 4, drop: 'clock' })
  const before = (await state()).run.timeLeft
  await gift.tap()
  const after = (await state()).run.timeLeft
  assert.ok(after > before + 4000 && after <= before + 8000)
  assert.equal(await gift.isVisible(), false)
  await open(500, { peak: 3, drop: 'bloom' })
  for (const [width, height] of [
    [280, 500],
    [320, 568],
    [390, 844],
    [480, 320],
    [568, 320],
    [768, 860],
    [768, 850],
    [1440, 900],
  ]) {
    await p.setViewportSize({ width, height })
    const bad = await gift.evaluate((el) => {
      const r = el.getBoundingClientRect()
      if (document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('button') !== el)
        return 'tap'
      return ['#heading', '#stage', '#settings', '#shop', '#map'].find((sel) => {
        const b = document.querySelector(sel).getBoundingClientRect()
        return r.x < b.right && r.right > b.x && r.y < b.bottom && r.bottom > b.y
      })
    })
    assert.equal(bad, undefined, width + ' x ' + height + ' ' + bad)
  }
  await gift.press('Enter')
  assert.equal(await gift.isVisible(), false)
  assert.deepEqual(errors, [])
  console.log('Sky: collect, pause, restore, award, burst, reduced motion, burr, time and eight layouts OK')
} finally {
  await browser.close()
}
