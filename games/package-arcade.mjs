import { readFile, writeFile } from 'node:fs/promises'
import { zipSync } from 'fflate'
import assert from 'node:assert/strict'

const root = new URL('./', import.meta.url)
const read = (name) => readFile(new URL(name, root))
let html = String(await read('index.html'))
const files = {}
for (const [dir, file] of [
  ['../', 'Kotogarden'],
  ['./guild-isles/', 'GuildIsles'],
  ['./neon-run/', 'NeonRun'],
  ['./sunrift/', 'Sunrift'],
]) {
  const name = file + '.html'
  files[name] = await read(dir + 'release/' + name)
  html = html.replace('href="' + dir + '"', 'href="' + name + '"')
}
for (const [_, path] of html.matchAll(/src="(.+?\.jpg)"/g)) {
  const name = 'art/' + path.replace('../', 'kotogarden/').replace('./', '').replace('/promo/', '-')
  files[name] = await read(path)
  html = html.replace(path, name)
}
const font = './neon-run/node_modules/@fontsource/russo-one/'
for (const range of ['cyrillic', 'latin']) {
  const name = 'russo-one-' + range + '-400-normal.woff2'
  files['art/' + name] = await read(font + 'files/' + name)
  html = html.replace(font + 'files/' + name, 'art/' + name)
}
files['art/Russo-One-LICENSE.txt'] = await read(font + 'LICENSE')
for (const [_, link] of html.matchAll(/(?:href="|src="|url\(')([^"']+)/g)) {
  if (!link.startsWith('data:')) assert.ok(link in files, link)
}
files['index.html'] = Buffer.from(html)
await writeFile(new URL('Arcade.zip', root), zipSync(files, { level: 8, mtime: new Date(2026, 0, 1) }))
