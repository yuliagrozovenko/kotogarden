import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { launchBrowser } from './browser.mjs'
import { start, fresh, layout, deal } from '../src/game.js'

// Capture only the offline client's sound effects. The destination branch
// receives no microphone, OS audio, advertising or music from this profile.
function setup(seed) {
  localStorage.setItem('kotogarden_v2:browser', JSON.stringify(seed))
  const connect = AudioNode.prototype.connect
  AudioNode.prototype.connect = function (to, ...args) {
    if (to === this.context.destination && !window.recording) {
      const output = this.context.createMediaStreamDestination()
      connect.call(this, output)
      const recorder = new MediaRecorder(output.stream, { mimeType: 'audio/webm;codecs=opus' })
      const chunks = []
      recorder.addEventListener('dataavailable', (event) => chunks.push(event.data))
      window.recording = { recorder, started: Date.now(), chunks }
      recorder.start()
    }
    return connect.call(this, to, ...args)
  }
}
async function stop() {
  const { recorder, started, chunks } = window.recording
  await new Promise((resolve) => {
    recorder.onstop = resolve
    recorder.stop()
  })
  const reader = new FileReader()
  const data = await new Promise((resolve) => {
    reader.onload = () => resolve(reader.result.split(',')[1])
    reader.readAsDataURL(new Blob(chunks))
  })
  return { data, started }
}

const out = resolve(process.argv[2] || 'dist/raw')
await mkdir(out, { recursive: true })
const game = pathToFileURL(resolve('release/Kotogarden.html')).href
const browser = await launchBrowser()
try {
  for (const phone of [false, true]) {
    if (!phone && process.argv.includes('--phone')) continue
    const name = phone ? 'gameplay-vertical' : 'gameplay'
    const size = phone ? { width: 720, height: 1280 } : { width: 1280, height: 720 }
    const viewport = size
    const context = await browser.newContext({
      viewport,
      hasTouch: phone,
      isMobile: phone,
      deviceScaleFactor: 1,
      recordVideo: { dir: out, size },
    })
    const run = start(phone ? 4 : 1),
      seed = {
        ...fresh(),
        music: false,
        sound: true,
        effects: true,
        stars: Array(run.level - 1).fill(3),
        run,
      }
    await context.addInitScript(setup, seed)
    const page = await context.newPage(),
      errors = []
    const timeline = { size, level: run.level, events: [] }
    page.on('pageerror', (e) => errors.push(e.message))
    const origin = Date.now()
    await page.goto(game)
    await page.locator('dialog[open] .welcome-play').click()
    await page.waitForSelector('#game:not([hidden]):not([inert])')
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(1150)
    timeline.start = Date.now() - origin
    for (const id of deal(run, layout(run.level)).slice(0, 15)) {
      const tile = page.locator('.targets button').nth(id)
      assert.equal(await tile.getAttribute('aria-disabled'), 'false')
      if (phone) await tile.tap()
      else await tile.click()
      timeline.events.push([id, Date.now() - origin])
      await page.waitForTimeout(1100)
    }
    const sound = await page.evaluate(stop)
    timeline.sound = sound.started - origin
    const video = page.video()
    await context.close()
    await video.saveAs(resolve(out, name + '.webm'))
    await video.delete()
    await writeFile(resolve(out, name + '-fx.webm'), Buffer.from(sound.data, 'base64'))
    await writeFile(resolve(out, name + '.json'), JSON.stringify(timeline, null, 2))
    console.log(name, timeline, errors)
    assert.deepEqual(errors, [])
  }
} finally {
  await browser.close()
}
