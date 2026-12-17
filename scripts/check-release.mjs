import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { unzipSync } from 'fflate'
import { checkServerSources } from './release-server.mjs'
const manifest = await readFile('release/SHA256SUMS.txt', 'utf8')
const expected = new Set([
  'web.zip',
  'vk.zip',
  'vk-paid.zip',
  'ok.zip',
  'server.zip',
  'site.zip',
  'yandex.zip',
  'yandex-ads.zip',
  'yandex-restore.zip',
  'Kotogarden.html',
])
function checkClient(name, chunks) {
  const vk = name === 'vk.zip' || name === 'vk-paid.zip' || name === 'ok.zip'
  const ya = name === 'yandex.zip' || name === 'yandex-ads.zip' || name === 'yandex-restore.zip'
  const site = name === 'site.zip'
  const paidYa = name === 'yandex.zip' || name === 'yandex-restore.zip'
  for (const [marker, required] of [
    ['vk-connect', vk],
    ['VKWebAppShowOrderBox', vk],
    ['YaGames', ya],
    ['getPlayer', ya],
    ['showRewardedVideo', ya],
    ['getPayments', paidYa],
    ['getPurchases', paidYa],
    ['getCatalog', name === 'yandex.zip'],
    ['.purchase(', name === 'yandex.zip'],
    ['consumePurchase', paidYa],
    ['/sdk.js', ya],
    ['auth.robokassa.ru', site],
    ['web-session', site],
    ['href="/shop"', site],
    ['ОК через VK ID', site],
    ['Яндекс ID', site || ya],
    ['oauth-start', site],
    ['oauth-finish', site],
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
  if (name === 'server.zip') {
    assert.deepEqual(
      Object.keys(files).sort(),
      [
        'server/index.js',
        'server/http.js',
        'server/oauth.js',
        'server/orders.js',
        'server/service.js',
        'server/web.js',
        'server/public-shop.js',
        'server/record-refund.js',
        'server/record-terminal.js',
        'src/game.js',
        'src/campaign.js',
        'src/product.js',
        'docs/DEPLOY.md',
        'package.json',
      ].sort()
    )
    await checkServerSources(files, (key) => readFile(key))
    continue
  }
  for (const path of ['index.html', 'licenses.txt']) assert.ok(files[path]?.length, name + ' / ' + path)
  assert.equal(
    Buffer.from(files['index.html']).toString('utf8').includes('/sdk.js'),
    name.startsWith('yandex'),
    name
  )
  const needsBridge = name === 'vk.zip' || name === 'vk-paid.zip' || name === 'ok.zip'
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
