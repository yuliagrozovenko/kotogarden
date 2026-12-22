import { build } from 'vite'
import { zipSync } from 'fflate'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'

const files = []
async function record(name, bytes) {
  files.push(createHash('sha256').update(bytes).digest('hex') + '  ' + name)
  await writeFile('release/' + name, bytes)
}
const licenses = await Promise.all(
  ['three', '@fontsource/nunito', '@vkontakte/vk-bridge', '@swc/helpers'].map(
    async (name) => name + '\n' + (await readFile('node_modules/' + name + '/LICENSE', 'utf8'))
  )
)
await mkdir('release', { recursive: true })
for (const mode of [
  'production',
  'yandex',
  'yandex-ads',
  'yandex-restore',
  'vk',
  'vk-paid',
  'ok',
  'site',
  'offline',
]) {
  const dir = 'dist/' + (mode === 'production' ? 'web' : mode)
  await build({ mode, build: { outDir: dir, emptyOutDir: true }, logLevel: 'warn' })
  const notice = licenses.slice(0, mode.startsWith('vk') || mode === 'ok' ? 4 : 2).join('\n\n')
  if (mode === 'offline') {
    const favicon = 'data:image/svg+xml;base64,' + (await readFile('src/art/paw.svg')).toString('base64')
    const html = (await readFile(dir + '/index.html', 'utf8')).replace(
      /href="\.\/paw-[^"]+svg"/,
      'href="' + favicon + '"'
    )
    await record('Kotogarden.html', Buffer.from(html + '\n<!--\n' + notice.replaceAll('--', '- -') + '\n-->'))
    continue
  }
  await writeFile(dir + '/licenses.txt', notice)
  const data = {}
  // Корень перед вложенными файлами. Порядок readdir для Db и DP зависит от ОС.
  const keys = (await readdir(dir, { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile())
    .map((entry) =>
      resolve(entry.parentPath, entry.name)
        .slice(resolve(dir).length + 1)
        .replaceAll('\\', '/')
    )
    .sort((a, b) => Number(a.includes('/')) - Number(b.includes('/')) || (a < b ? -1 : a > b ? 1 : 0))
  for (const key of keys) data[key] = await readFile(resolve(dir, key))
  await record(
    (mode === 'production' ? 'web' : mode) + '.zip',
    zipSync(data, { level: 8, mtime: new Date(2026, 0, 1) })
  )
}
// Сервер — отдельный пакет. Не распаковывать внутри публичной директории.
const server = {}
for (const path of [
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
]) {
  server[path] = await readFile(path)
}
server['package.json'] = Buffer.from(
  JSON.stringify({
    name: 'kotogarden-server',
    private: true,
    type: 'module',
    engines: { node: '>=24' },
    scripts: { start: 'node --env-file-if-exists=.env.orders server/index.js' },
  })
)
await record('server.zip', zipSync(server, { level: 8, mtime: new Date(2026, 0, 1) }))
await writeFile('release/SHA256SUMS.txt', files.join('\n') + '\n')
console.log(files.join('\n'))
