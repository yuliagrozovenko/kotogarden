import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { launchBrowser } from './browser.mjs'
import { start, fresh, deal, layout } from '../src/game.js'

const pass = Number(process.argv[2] || 1)
assert.ok(Number.isInteger(pass) && pass >= 1 && pass <= 50)
const mode = process.argv[3],
  capture = mode === 'capture',
  baseline = mode === 'before'
const width = [280, 320, 360, 390, 412, 480, 568, 768, 1024, 1280][(pass - 1) % 10]
const height = width < 440 ? 640 : width < 650 ? 320 : 720
const level = 1 + (pass - 1) * 10
const out = resolve('dist/qa50', baseline ? 'before' : 'samples')
if (capture || baseline) await mkdir(out, { recursive: true })
const game = pathToFileURL(resolve(baseline ? 'dist/qa50/baseline.html' : 'release/Kotogarden.html')).href
const browser = await launchBrowser()
const errors = []
try {
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: true,
    deviceScaleFactor: 1,
    reducedMotion: pass % 2 ? 'reduce' : 'no-preference',
  })
  page.setDefaultTimeout(7500)
  page.on('pageerror', (e) => errors.push(e.message))
  const run = start(level)
  await page.addInitScript((seed) => localStorage.setItem('kotogarden_v2:browser', JSON.stringify(seed)), {
    ...fresh(),
    stars: Array(level - 1).fill(3),
    run,
  })
  async function enterBoard(target) {
    await target.goto(game)
    await target.waitForSelector('#game:not([hidden])')
    const play = target.locator('dialog[open] .welcome-play')
    // Текущий выпуск начинается в меню; старый снимок «до» мог сразу открывать поле.
    if (!baseline || (await play.isVisible())) {
      await play.click()
      await play.waitFor({ state: 'hidden' })
    }
    await target.evaluate(() => document.fonts.ready)
  }
  await enterBoard(page)
  const snap = async (n) => {
    if (capture || baseline) await page.screenshot({ path: join(out, n + '.jpg'), quality: 90 })
  }
  const items = page.locator('.targets button')
  const ids = deal(run, layout(level))
  if (capture) {
    // Документируем саму игру: кадры берутся из браузера, длительность — из часов захвата.
    const film = await browser.newPage({
      viewport: { width: 960, height: 540 },
      reducedMotion: 'no-preference',
    })
    film.on('pageerror', (e) => errors.push(e.message))
    await enterBoard(film)
    const movieRun =
      (await film.evaluate(() => JSON.parse(localStorage.getItem('kotogarden_v2:browser') || 'null')?.run)) ??
      start(1)
    const moves = deal(movieRun, layout(1))
    const frames = []
    const begin = Date.now()
    let next = 0
    while (Date.now() - begin < 8500 || next < 4) {
      if (next < 6 && Date.now() - begin > 550 + next * 1100) {
        const tile = film.locator('.targets button').nth(moves[next])
        assert.equal(await tile.getAttribute('aria-disabled'), 'false')
        await tile.click()
        next++
      }
      const filename = 'frame-' + String(frames.length).padStart(4, '0') + '.jpg'
      const time = Date.now()
      await film.screenshot({ path: join(out, filename), quality: 84 })
      frames.push({ filename, time })
      await new Promise((r) => setTimeout(r, 60))
    }
    const manifest =
      frames
        .map(
          ({ filename, time }, i) =>
            "file '" + filename + "'\nduration " + ((frames[i + 1]?.time ?? time + 100) - time) / 1000
        )
        .join('\n') +
      "\nfile '" +
      frames.at(-1).filename +
      "'\n"
    await writeFile(join(out, 'frames.txt'), manifest)
    const ff = spawnSync(
      'ffmpeg',
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-y',
        '-f',
        'concat',
        '-safe',
        '1',
        '-i',
        'frames.txt',
        '-vf',
        'fps=20',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '25',
        '-pix_fmt',
        'yuv420p',
        '-an',
        '-movflags',
        '+faststart',
        'kotogarden-play.mp4',
      ],
      { cwd: out, stdio: 'inherit' }
    )
    assert.equal(ff.status, 0)
    await film.close()
  }
  for (const id of ids.slice(0, 2)) {
    const t = items.nth(id)
    assert.equal(await t.getAttribute('aria-disabled'), 'false')
    await t.tap()
  }
  assert.equal(await page.locator('.filled').count(), 2)
  await snap('board')
  const act = (a) => page.locator('dialog[open] [data-act="' + a + '"]')
  await page.tap('#settings')
  await snap('pause')
  await act('rules').tap()
  await snap('guide')
  if (!baseline) {
    assert.equal(await page.locator('.sample-tray .fruit').count(), 3)
    const summaries = page.locator('.field-notes details > summary')
    assert.deepEqual(await summaries.allTextContents(), [
      'Подарки с неба и репейник',
      'Замки, лёд и грядки',
      'Цветки и заказы кота',
      'Звёзды и награды',
    ])
    for (const s of await summaries.all()) {
      await s.tap()
      assert.ok(await s.evaluate((el) => el.parentElement.open))
      await s.tap()
    }
    assert.ok(await page.locator('dialog').evaluate((e) => e.scrollWidth <= e.clientWidth + 1))
    if (pass % 2) await page.keyboard.press('Escape')
    else await act('back-rules').tap()
    assert.equal(await page.evaluate(() => document.activeElement?.dataset.act), 'rules')
    await act('resume').tap()
    assert.equal(await page.locator('.filled').count(), 2)
    await page.tap('#heading')
    assert.equal(await page.locator('#modal-title').innerText(), 'Цели уровня')
    await snap('goals')
    await page.tap('.close')
    await page.tap('#map')
    await snap('map')
    await act('records').tap()
    await snap('record')
    await act('back-records').tap()
    await act('glade').tap()
    await snap('glade')
    await act('back').tap()
    await page.tap('.close')
    await page.tap('#shop')
    await snap('shop')
    await page.tap('.close')
  }
  assert.deepEqual(errors, [])
  console.log(JSON.stringify({ pass, level, width, height, mode: mode || 'test', pageErrors: errors }))
} finally {
  await browser.close()
}
