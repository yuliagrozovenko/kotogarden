import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { unzipSync } from 'fflate'
import { launchBrowser } from './browser.mjs'
import { blocked, bouquetTrail, deal, fresh, fruitNames, layout, pick, start } from '../src/game.js'
import { fruitCue } from '../src/audio.js'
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
      let analyser, output
      let samples = new Float32Array(512)
      window.kotoAudio = {
        projects: 0,
        notes: [],
        queue: [],
        watchReward() {
          // Короткое окно после возврата click() может пропустить всю награду.
          // Подключаем новый анализатор после тишины, без истории кнопок меню.
          output.disconnect(analyser)
          analyser = output.context.createAnalyser()
          samples = new Float32Array(32768)
          analyser.fftSize = samples.length
          output.connect(analyser)
        },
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
            if (target === context.destination) {
              output = node
              connect(analyser)
            }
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
  // Синтетический переход сохраняет проверку запрета звука до первого жеста.
  await page.locator('.welcome-play').evaluate((button) => button.click())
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

async function harvest() {
  const paths = new Set(),
    marks = new Set()
  // В этих раскладках есть по три открытые плитки нужного вида без ключа.
  const levels = [1, 1, 1, 10, 1, 2, 1, 7, 14, 31, 30, 73]
  assert.equal(levels.length, fruitNames.length)
  for (const [fruit, level] of levels.entries()) {
    const run = start(level),
      cells = layout(level)
    const ids = run.board
      .flatMap((f, i) => (f === fruit && !cells[i].key && !blocked(run, cells, i) ? [i] : []))
      .slice(0, 3)
    assert.equal(ids.length, 3, fruitNames[fruit])
    const p = await open('web', { width: 390, height: 844 }, true, {
      run,
      music: false,
      stars: Array(level - 1).fill(3),
    })
    await p.tap('#settings')
    await p.tap(act('resume'))
    await p.evaluate(() => {
      const native = Element.prototype.animate
      window.tapArt = []
      Element.prototype.animate = function (frames, options) {
        if (this.matches('.flying'))
          window.tapArt.push({
            turns: frames.map((f) => f.transform.match(/rotate\(([^)]+)\)/)[1]),
            mark: document.querySelector('.fruit-dust path').getAttribute('d'),
          })
        if (this.matches('.triple-cat')) window.burst = this.closest('.harvest-pop').dataset.fruit
        return native.call(this, frames, options)
      }
    })
    for (const [n, id] of ids.entries()) {
      const startAt = (await readNotes(p)).length
      await p.locator(tiles).nth(id).tap()
      const cue = fruitCue(fruit, n + 1).map(([, note, , , wave]) => [
        Math.round(440 * 2 ** ((note - 69) / 12)),
        wave,
      ])
      assert.deepEqual((await readNotes(p)).slice(startAt, startAt + cue.length), cue, fruitNames[fruit])
    }
    const { art, burst } = await p.evaluate(() => ({ art: window.tapArt, burst: window.burst }))
    assert.equal(art.length, 3)
    assert.equal(burst, String(fruit))
    paths.add(art[0].turns.join())
    marks.add(art[0].mark)
    assert.equal(await p.locator('.filled').count(), 0)
    await p.waitForSelector('.flying,.fruit-dust,.harvest-pop', { state: 'detached' })
    await p.close()
  }
  assert.equal(paths.size, fruitNames.length)
  assert.equal(marks.size, fruitNames.length)
  console.log('12 fruits: three taps each, distinct audio, motion, particles and clean tray OK')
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
  await p.tap('.welcome-play')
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
    { ...order, expected: [], victory: false, muted: true },
    { ...finale, expected: [294, 587, 740, 880, 1175], victory: true },
  ]
  for (const scene of scenes) {
    const p = await open('web', { width: 1280, height: 720 }, false, {
      stars: [3, 3],
      run: scene.before,
      music: false,
    })
    await p.click('#settings')
    if (scene.muted) await p.click(act('effects'))
    await p.click(act('resume'))
    await quiet(p)
    const from = (await readNotes(p)).length
    const tile = p.locator(tiles).nth(scene.id)
    if (scene.victory) {
      await tile.click()
      await p.waitForSelector('dialog[open]')
    } else {
      await p.evaluate(() => window.kotoAudio.watchReward())
      assert.ok(await p.evaluate(() => window.kotoAudio.peak() < 0.001))
      if (scene.muted) {
        await tile.click()
        assert.ok(await p.evaluate(() => window.kotoAudio.peak() < 0.001))
        await quiet(p)
      } else {
        await Promise.all([heard(p), tile.click()])
      }
      assert.equal(
        await p.evaluate(() => JSON.parse(localStorage.getItem('kotogarden_v2:browser')).run.delivered),
        true
      )
    }
    const pitches = (await readNotes(p)).slice(from).map(([hz]) => hz)
    if (!scene.muted && !scene.victory) {
      const fruit = scene.before.board[scene.id]
      const motif = fruitCue(fruit, 3).map(([, note]) => Math.round(440 * 2 ** ((note - 69) / 12)))
      assert.deepEqual(pitches, [...motif, ...scene.expected])
    } else assert.deepEqual(scene.muted ? pitches : pitches.slice(-scene.expected.length), scene.expected)
    await p.close()
  }
}

async function album() {
  const p = await open('web', { width: 320, height: 568 }, true, {
    stars: Array(15).fill(3),
    run: start(16),
    flowers: bouquetTrail(fresh(), 0).levels,
    effects: false,
    music: false,
  })
  const profile = () => p.evaluate(() => localStorage.getItem('kotogarden_v2:browser'))
  const before = await profile()
  await p.tap('#map')
  await p.tap(act('prev'))
  await p.tap(act('records'))
  assert.equal(await p.textContent('.record-info h2'), 'Яблочный дворик')
  assert.ok(
    await p
      .locator('#modal')
      .evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)
  )
  await p.locator(act('listen')).evaluate((button) => button.click())
  assert.equal(await p.evaluate(() => window.kotoAudio.projects), 0)
  await p.tap(act('listen'))
  await heard(p)
  assert.match(await p.textContent('.record-state'), /дуэт/)
  const spinning = () => p.locator('.record-disc').evaluate((el) => el.getAnimations().length)
  assert.ok(await spinning())
  await p.emulateMedia({ reducedMotion: 'reduce' })
  assert.equal(await spinning(), 0)
  await p.tap(act('record-side'))
  await quiet(p)
  await p.tap(act('listen'))
  await heard(p)
  assert.equal(await spinning(), 0)
  assert.match(await p.textContent('.record-state'), /соло/)
  await p.tap(act('record-prev'))
  await quiet(p)
  assert.ok(await p.isDisabled(act('listen')))
  assert.match(await p.textContent('.record-info'), /495/)
  await p.tap(act('record-latest'))
  assert.equal(await p.textContent('.record-info h2'), 'Ягодная опушка')
  await p.keyboard.press('Enter')
  await heard(p)
  await p.keyboard.press('Escape')
  await quiet(p)
  assert.equal(await p.textContent('.pageturn h2'), 'Яблочный дворик')
  assert.ok(await p.locator(act('records')).evaluate((el) => document.activeElement === el))
  // На третьей последовательной отмене native cancel может уже не
  // допускать preventDefault. Карта должна остаться открытой каждый раз.
  for (let i = 0; i < 4; i++) {
    await p.tap(act('records'))
    await p.keyboard.press('Escape')
    assert.ok(await p.locator('dialog').isVisible())
    assert.ok(await p.locator(act('records')).evaluate((el) => el === document.activeElement))
  }
  assert.equal(await profile(), before)
  await p.evaluate(() => {
    for (const side of ['left', 'right'])
      document.documentElement.style.setProperty('--inset-' + side, '32px')
  })
  // Цветок выступает за свою плитку. Проверяем его и каждую кнопку
  // относительно края окна; текст кнопок проигрывателя внутри кнопки.
  const fits = () =>
    p.locator('#modal').evaluate((modal) => {
      const bounds = modal.getBoundingClientRect()
      const overflow = [...modal.querySelectorAll('button, .flower')]
        .filter((el) => {
          const box = el.getBoundingClientRect()
          return (
            box.left < bounds.left ||
            box.right > bounds.right ||
            (el.closest('.record-panel') && el.scrollWidth > el.clientWidth)
          )
        })
        .map((el) => el.dataset.act || el.className)
      if (!modal.open || modal.scrollWidth > modal.clientWidth) overflow.push('modal')
      return overflow
    })
  assert.deepEqual(await fits(), [])
  await p.tap(act('records'))
  assert.deepEqual(await fits(), [])
  await p.tap(act('record-prev'))
  assert.deepEqual(await fits(), [])
  await p.setViewportSize({ width: 568, height: 320 })
  await p.tap(act('record-latest'))
  await p.tap(act('listen'))
  await heard(p)
  assert.deepEqual(await fits(), [])
  await p.tap(act('back-records'))
  await quiet(p)
  await p.keyboard.press('Escape')
  assert.ok(!(await p.locator('dialog').isVisible()))
  assert.equal(await p.evaluate(() => document.activeElement.id), 'map')
  await p.tap('#heading')
  await p.waitForSelector('.level-goals')
  await p.keyboard.press('Escape')
  assert.ok(!(await p.locator('dialog').isVisible()))
  assert.equal(await p.evaluate(() => document.activeElement.id), 'heading')
  await p.close()
  const y = await open('yandex-ads', { width: 1280, height: 720 }, false, { music: true, effects: false })
  await y.click('#map')
  await y.click(act('records'))
  await y.click(act('listen'))
  await heard(y)
  await y.evaluate(() => window.events.game_api_pause())
  await quiet(y)
  await y.evaluate(() => window.events.game_api_resume())
  await quiet(y)
  assert.equal(await y.textContent(act('listen')), 'Слушать')
  await y.click(act('listen'))
  await heard(y)
  await y.click(act('listen'))
  await quiet(y)
  await y.click(act('back-records'))
  await y.keyboard.press('Escape')
  await heard(y)
  await y.click('#sound')
  await y.click('#map')
  await y.click(act('records'))
  assert.ok(await y.isDisabled(act('listen')))
  await quiet(y)
  await y.close()
}

try {
  await harvest()
  await mobile()
  await desktop()
  await mapMusic()
  await awards()
  await album()
  assert.deepEqual(unexpected, [])
  console.log(
    'Audio: PCM after gesture, distinct tile/three/order/victory, independent modes, mute recovered, SDK/hidden/ad fade and exact score changes 1→2→daily→2 + 500, solo/duet, album focus and no write OK'
  )
} finally {
  await browser.close()
}
