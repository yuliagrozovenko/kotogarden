import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { unzipSync } from 'fflate'
import { launchBrowser } from './browser.mjs'
import { deal, fresh, layout, pick, start } from '../src/game.js'
import { composeGardenScore } from '../src/score.js'

const browser = await launchBrowser()
const unexpected = []
const act = (id) => '[data-act="' + id + '"]'
const tiles = '.targets button'
const type = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript',
  css: 'text/css',
  webp: 'image/webp',
  woff2: 'font/woff2',
  svg: 'image/svg+xml',
}
const yandex = `
  window.events = {};
  window.YaGames = { init: async () => ({
    on: (key, fn) => { window.events[key]=fn },
    features: { LoadingAPI: { ready() {} }, GameplayAPI: { start() {}, stop() {} } },
    getPlayer: async () => ({ getUniqueID: ()=>'guest', isAuthorized: () => false, getData:async()=>({}), setData:async()=>{} }),
    adv: { showRewardedVideo: ({callbacks}) => { window.finishMockAd=() => callbacks.onClose() } }
  }) };
`
async function open(mode, viewport, touch, settings) {
  const bundle = unzipSync(await readFile('release/' + mode + '.zip'))
  const page = await browser.newPage({ viewport, hasTouch: touch, reducedMotion: 'no-preference' })
  page.on('pageerror', (err) => unexpected.push(err.message))
  await page.addInitScript(
    ({ seed, key }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(seed))
      const Native = window.AudioContext
      let analyser
      const samples = new Float32Array(512)
      window.kotoAudio = {
        projects: 0,
        notes: [],
        queue: [],
        peak() {
          if (!analyser) return 0
          analyser.getFloatTimeDomainData(samples)
          return samples.reduce((max, value) => Math.max(max, Math.abs(value)), 0)
        },
      }
      window.AudioContext = class extends Native {
        constructor() {
          super()
          window.kotoAudio.projects++
          analyser = this.createAnalyser()
          analyser.fftSize = samples.length
        }
        createGain() {
          const node = super.createGain()
          const context = this
          const connect = node.connect.bind(node)
          node.connect = (target, ...args) => {
            if (target === context.destination) connect(analyser)
            return connect(target, ...args)
          }
          return node
        }
        createOscillator() {
          const source = super.createOscillator()
          const start = source.start.bind(source)
          const stop = source.stop.bind(source)
          let record
          source.start = (when) => {
            const hz = Math.round(source.frequency.value)
            record = { at: when, until: Infinity, hz, wave: source.type }
            window.kotoAudio.notes.push([hz, source.type])
            window.kotoAudio.queue.push(record)
            return start(when)
          }
          source.stop = (when) => {
            if (record) record.until = when
            return stop(when)
          }
          return source
        }
      }
    },
    { key: 'kotogarden_v2:' + (mode === 'web' ? 'browser' : 'ya_guest'), seed: { ...fresh(), ...settings } }
  )
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    const file = url.pathname.slice(1)
    if (url.hostname === 'audio.invalid' && mode === 'yandex-ads' && file === 'sdk.js')
      return route.fulfill({ contentType: type.js, body: yandex })
    if (url.hostname === 'audio.invalid' && bundle[file])
      return route.fulfill({ contentType: type[file.split('.').at(-1)], body: Buffer.from(bundle[file]) })
    unexpected.push('Unexpected request: ' + url.hostname)
    return route.abort()
  })
  await page.goto('https://audio.invalid/index.html')
  await page.waitForSelector('#game')
  assert.equal(await page.evaluate(() => window.kotoAudio.projects), 0)
  return page
}

const readNotes = (p) => p.evaluate(() => window.kotoAudio.notes)
const heard = (p) => p.waitForFunction(() => window.kotoAudio.peak() >= 0.003, undefined, { polling: 30 })
async function quiet(p) {
  await p.waitForFunction(() => window.kotoAudio.peak() < 0.001, undefined, { polling: 30 })
  const before = (await readNotes(p)).length
  // Окно дольше одного шага мелодии: проверяем, что нет новых нот.
  await p.waitForTimeout(540)
  assert.equal((await readNotes(p)).length, before)
  assert.ok(await p.evaluate(() => window.kotoAudio.peak() < 0.001))
}

async function mobile() {
  const p = await open('web', { width: 320, height: 600 }, true, { music: true, effects: false })
  const route = deal(start(1), layout(1))
  const pick = (turn) => p.locator(tiles).nth(route[turn]).tap()
  await p.evaluate((id) => document.querySelectorAll('.targets button')[id].click(), route[0])
  assert.equal(await p.evaluate(() => window.kotoAudio.projects), 0, 'synthetic click cannot unlock audio')
  await p.tap('#undo')
  await pick(0)
  await heard(p)
  await p.tap('#settings')
  await quiet(p)
  assert.equal(await p.getAttribute(act('music'), 'aria-checked'), 'true')
  assert.equal(await p.getAttribute(act('effects'), 'aria-checked'), 'false')
  await p.tap(act('effects'))
  await p.tap(act('music'))
  assert.equal(await p.getAttribute(act('music'), 'aria-checked'), 'false')
  assert.equal(await p.getAttribute(act('effects'), 'aria-checked'), 'true')
  await p.tap(act('resume'))
  const measure = async (turn) => {
    const before = (await readNotes(p)).length
    await pick(turn)
    return (await readNotes(p)).slice(before)
  }
  const a = await measure(1)
  const triple = await measure(2)
  const b = await measure(3)
  assert.ok(a.length >= 2 && b.length >= 2 && triple.length >= 3)
  assert.notDeepEqual(a, b)
  assert.notDeepEqual(a, triple)
  await p.keyboard.press('m')
  await quiet(p)
  assert.equal(await p.getAttribute('#sound', 'aria-pressed'), 'false')
  assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('kotogarden_v2:browser')).sound), false)
  await p.reload()
  await p.waitForSelector('#game')
  assert.equal(await p.evaluate(() => window.kotoAudio.projects), 0)
  assert.equal(await p.getAttribute('#sound', 'aria-pressed'), 'false')
  await p.tap('#settings')
  assert.equal(await p.getAttribute(act('music'), 'aria-checked'), 'false')
  assert.equal(await p.getAttribute(act('effects'), 'aria-checked'), 'true')
  await quiet(p)
  await p.close()
}

async function desktop() {
  const p = await open('yandex-ads', { width: 1280, height: 720 }, false, { music: true })
  await p
    .locator(tiles + '[aria-disabled=false]:visible')
    .first()
    .press('Enter')
  await heard(p)
  await p.evaluate(() => {
    window.testHidden = (hidden) => {
      if (hidden) Object.defineProperty(document, 'hidden', { configurable: true, value: true })
      else delete document.hidden
      document.dispatchEvent(new Event('visibilitychange'))
    }
    window.events.game_api_pause()
    window.testHidden(true)
  })
  await quiet(p)
  await p.evaluate(() => window.events.game_api_resume())
  await quiet(p)
  await p.evaluate(() => window.testHidden(false))
  await heard(p)
  await p.click('#sound')
  await quiet(p)
  await p.evaluate(() => {
    document.getElementById('sound').addEventListener('click', () => window.testHidden(true), { once: true })
  })
  await p.click('#sound')
  assert.equal(await p.getAttribute('#sound', 'aria-pressed'), 'true')
  await quiet(p)
  await p.evaluate(() => window.testHidden(false))
  await heard(p)
  await p.click('#shop')
  await p.click(act('ad'))
  await p.waitForFunction(() => !!window.finishMockAd && document.querySelector('dialog').inert)
  await quiet(p)
  await p.evaluate(() => window.finishMockAd())
  await p.click(act('back'))
  await heard(p)
  await p.close()
}

async function expectedScore(p, level, before) {
  const score = composeGardenScore(level)
  const expected = score.events.filter(([at]) => at < 1.65)
  await p.waitForFunction((count) => window.kotoAudio.queue.length >= count, before + expected.length)
  const list = await p.evaluate((offset) => {
    const queue = window.kotoAudio.queue
    return {
      calls: queue.slice(offset),
      oldEnd: Math.max(0, ...queue.slice(0, offset).map((e) => e.until)),
    }
  }, before)
  const first = list.calls[0].at
  assert.ok(first > list.oldEnd, 'previous score fades completely first: ' + level)
  for (const [i, [at, midi, , , wave]] of expected.entries()) {
    assert.equal(list.calls[i].hz, Math.round(440 * 2 ** ((midi - 69) / 12)), 'pitch ' + level + ':' + i)
    assert.equal(list.calls[i].wave, wave)
    assert.ok(Math.abs(list.calls[i].at - first - at) < 1e-5, 'rhythm ' + level + ':' + i)
  }
  await heard(p)
}

async function mapMusic() {
  const p = await open('web', { width: 320, height: 600 }, true, {
    music: true,
    effects: false,
    stars: [3],
  })
  // Не меняем поле для разблокировки WebAudio; открытое меню должно быть тихим.
  await p.tap('#settings')
  await quiet(p)
  let before = (await readNotes(p)).length
  await p.tap(act('resume'))
  await expectedScore(p, 1, before)
  await p.tap('#map')
  await p.tap(act('2'))
  await quiet(p)
  before = (await readNotes(p)).length
  await p.tap(act('begin'))
  await expectedScore(p, 2, before)

  await p.tap('#map')
  await quiet(p)
  before = (await readNotes(p)).length
  await p.tap(act('daily'))
  const dailyLevel = await p.evaluate(
    () => JSON.parse(localStorage.getItem('kotogarden_v2:browser')).run.level
  )
  assert.ok(dailyLevel > 500)
  await expectedScore(p, dailyLevel, before)
  await p.tap('#map')
  await quiet(p)
  before = (await readNotes(p)).length
  await p.tap(act('daily'))
  await expectedScore(p, 2, before)
  assert.equal(await p.textContent('#level'), 'Уровень 2')
  await p.close()

  const last = await open('web', { width: 1280, height: 720 }, false, {
    music: true,
    effects: false,
    stars: Array(499).fill(3),
    run: start(500),
  })
  await last.locator('#settings').press('Enter')
  await quiet(last)
  before = (await readNotes(last)).length
  await last.locator(act('resume')).press('Enter')
  await expectedScore(last, 500, before)
  assert.equal(await last.textContent('#level'), 'Уровень 500')
  await last.close()
}

async function awards() {
  const run = start(3)
  const cells = layout(3)
  const route = deal(run, cells)
  let order
  let finale
  for (const id of route) {
    const before = structuredClone(run)
    assert.ok(pick(run, cells, id))
    if (!before.delivered && run.delivered) order = { id, before }
    if (run.board.every((fruit) => fruit < 0)) finale = { id, before }
  }
  assert.ok(order && finale)
  const scenes = [
    { ...order, expected: [392, 494, 587, 988], victory: false },
    { ...finale, expected: [294, 587, 740, 880, 1175], victory: true },
  ]
  for (const scene of scenes) {
    const p = await open('web', { width: 1280, height: 720 }, false, {
      stars: [3, 3],
      run: scene.before,
      music: false,
    })
    await p.click('#settings')
    await p.click(act('resume'))
    await quiet(p)
    const from = (await readNotes(p)).length
    await p.locator(tiles).nth(scene.id).click()
    if (scene.victory) await p.waitForSelector('dialog[open]')
    else await heard(p)
    const pitches = (await readNotes(p)).slice(from).map(([hz]) => hz)
    assert.deepEqual(pitches.slice(-scene.expected.length), scene.expected)
    await p.close()
  }
}

try {
  await mobile()
  await desktop()
  await mapMusic()
  await awards()
  assert.deepEqual(unexpected, [])
  console.log(
    'Audio: PCM after gesture, distinct tile/three/order/victory, independent modes, mute recovered, SDK/hidden/ad fade and exact score changes 1→2→daily→2 + 500 OK'
  )
} finally {
  await browser.close()
}
