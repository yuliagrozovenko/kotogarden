import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { launchBrowser } from './browser.mjs'

const [directory, ...requested] = process.argv.slice(2)
if (!directory) throw Error('node scripts/render-score.mjs <выходная папка> [уровни, по умолчанию 1 241 500]')
const levels = requested.length ? requested.map(Number) : [1, 241, 500]
assert.ok(levels.every((id) => Number.isSafeInteger(id) && id >= 1 && id <= 500))
await mkdir(directory, { recursive: true })
const browser = await launchBrowser()
try {
  const page = await browser.newPage()
  const origin = 'https://koto-score.invalid'
  const modules = new Map(
    await Promise.all(
      ['audio.js', 'score.js', 'game.js', 'campaign.js'].map(async (name) => [
        name,
        await readFile('src/' + name),
      ])
    )
  )
  await page.route('**/*', (route) => {
    const { origin: source, pathname } = new URL(route.request().url())
    const module = source === origin && modules.get(pathname.slice(1))
    if (module) return route.fulfill({ contentType: 'text/javascript', body: module })
    if (source === origin && pathname === '/')
      return route.fulfill({ contentType: 'text/html', body: '<html lang="ru"></html>' })
    return route.abort()
  })
  await page.goto(origin)
  for (const id of levels) {
    const { wav, peak, rms, family, pieceSeconds, eventCount } = await page.evaluate(async (id) => {
      const { composeGardenScore } = await import('/score.js')
      const { startGardenVoice, MUSIC_GAIN, MASTER_GAIN } = await import('/audio.js')
      const score = composeGardenScore(id)
      const rate = 24000
      const seconds = 6
      const count = rate * seconds
      const audio = new OfflineAudioContext(1, count, rate)
      const mix = audio.createGain()
      mix.gain.setValueAtTime(0, 0)
      mix.gain.linearRampToValueAtTime(MUSIC_GAIN * MASTER_GAIN, 0.06)
      mix.gain.setValueAtTime(MUSIC_GAIN * MASTER_GAIN, seconds - 0.28)
      mix.gain.linearRampToValueAtTime(0, seconds)
      mix.connect(audio.destination)
      const events = score.events.filter(([at]) => at < seconds - 0.13)
      for (const event of events) startGardenVoice(audio, mix, event, true, undefined, 0.055)
      const signal = (await audio.startRendering()).getChannelData(0)
      const buffer = new ArrayBuffer(44 + count * 2)
      const bytes = new Uint8Array(buffer)
      const view = new DataView(buffer)
      const ascii = (pos, word) => {
        for (let i = 0; i < word.length; i++) bytes[pos + i] = word.charCodeAt(i)
      }
      ascii(0, 'RIFF')
      view.setUint32(4, bytes.length - 8, true)
      ascii(8, 'WAVE')
      ascii(12, 'fmt ')
      view.setUint32(16, 16, true)
      view.setUint16(20, 1, true)
      view.setUint16(22, 1, true)
      view.setUint32(24, rate, true)
      view.setUint32(28, rate * 2, true)
      view.setUint16(32, 2, true)
      view.setUint16(34, 16, true)
      ascii(36, 'data')
      view.setUint32(40, count * 2, true)
      let peak = 0
      let energy = 0
      for (let i = 0; i < count; i++) {
        const sample = signal[i]
        peak = Math.max(peak, Math.abs(sample))
        energy += sample * sample
        view.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, sample)) * 32767), true)
      }
      let raw = ''
      for (let i = 0; i < bytes.length; i += 8192) raw += String.fromCharCode(...bytes.subarray(i, i + 8192))
      return {
        wav: btoa(raw),
        peak,
        rms: Math.sqrt(energy / count),
        family: score.family,
        pieceSeconds: score.duration,
        eventCount: events.length,
      }
    }, id)
    assert.ok(peak >= 0.012 && peak < 0.35 && rms >= 0.005 && rms < 0.15)
    const file = 'kotogarden-level-' + id + '.wav'
    const bytes = Buffer.from(wav, 'base64')
    await writeFile(join(directory, file), bytes)
    console.log(
      JSON.stringify({
        file,
        sha256: createHash('sha256').update(bytes).digest('hex'),
        family,
        pieceSeconds,
        eventCount,
        peak,
        rms,
      })
    )
  }
} finally {
  await browser.close()
}
