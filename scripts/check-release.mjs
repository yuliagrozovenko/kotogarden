import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { unzipSync } from 'fflate'
const manifest = await readFile('release/SHA256SUMS.txt', 'utf8')
const expected = new Set([
  'web.zip',
  'vk.zip',
  'vk-paid.zip',
  'site.zip',
  'yandex.zip',
  'yandex-ads.zip',
  'Kotogarden.html',
])
function checkClient(name, chunks) {
  const vk = name === 'vk.zip' || name === 'vk-paid.zip'
  const ya = name === 'yandex.zip' || name === 'yandex-ads.zip'
  const site = name === 'site.zip'
  const paidYa = name === 'yandex.zip'
  for (const [marker, required] of [
    ['vk-connect', vk],
    ['VKWebAppShowOrderBox', vk],
    ['YaGames', ya],
    ['getPlayer', ya],
    ['showRewardedVideo', ya],
    ['getPayments', paidYa],
    ['getPurchases', paidYa],
    ['getCatalog', paidYa],
    ['consumePurchase', paidYa],
    ['/sdk.js', ya],
    ['auth.robokassa.ru', site],
    ['web-session', site],
  ]) {
    assert.equal(
      chunks.some((chunk) => chunk.includes(marker)),
      required,
      name + ': ' + marker
    )
  }
}

for (const line of manifest.trim().split(/\r?\n/)) {
  const [hash, name] = line.split('  ')
  assert.ok(expected.delete(name), 'Unexpected or duplicate entry ' + name)
  const bytes = await readFile('release/' + name)
  assert.equal(createHash('sha256').update(bytes).digest('hex'), hash, name)
  if (name.endsWith('.html')) {
    checkClient(name, [bytes])
    continue
  }
  const files = unzipSync(bytes)
  for (const path of ['index.html', 'licenses.txt']) assert.ok(files[path]?.length, name + ' / ' + path)
  assert.equal(
    Buffer.from(files['index.html']).toString('utf8').includes('/sdk.js'),
    name.startsWith('yandex'),
    name
  )
  const needsBridge = name === 'vk.zip' || name === 'vk-paid.zip'
  checkClient(
    name,
    Object.entries(files)
      .filter(([path]) => /\.(?:js|html)$/.test(path))
      .map(([, data]) => Buffer.from(data))
  )
  for (const module of ['@vkontakte/vk-bridge', '@swc/helpers']) {
    assert.equal(Buffer.from(files['licenses.txt']).includes(module), needsBridge, name + ': ' + module)
  }
  for (const path of Object.keys(files)) {
    assert.ok(
      !/(^|\/)(?:\.env[^/]*|\.git|server|node_modules)(?:\/|$)|\.(?:sqlite|db|map)(?:$|-)/i.test(path),
      'Unexpected file in ' + name + ': ' + path
    )
  }
}
assert.deepEqual([...expected], [])
console.log('Release hashes, structure and SDK modes OK')
