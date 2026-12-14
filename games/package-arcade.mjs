import { readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { zipSync } from 'fflate'
import assert from 'node:assert/strict'
import { projects } from './projects.mjs'

const root = import.meta.dirname
// With an argument, read only the four sibling repositories' release and promo files.
const external = process.argv[2] && resolve(process.argv[2])
const source = ({ dir, name }) => (external ? join(external, name) : resolve(root, dir))
let html = String(await readFile(join(root, 'index.html')))
const files = {}
for (const project of projects) {
  files[project.html] = await readFile(join(source(project), 'release', project.html))
  html = html.replace('href="' + project.dir + '"', 'href="' + project.html + '"')
}
for (const [_, path] of html.matchAll(/src="(.+?\.jpg)"/g)) {
  const project = projects.find(({ dir }) => path.startsWith(dir + 'promo/'))
  assert.ok(project, path)
  const relative = path.slice(project.dir.length)
  const name = 'art/' + project.name + '-' + relative.slice('promo/'.length)
  files[name] = await readFile(join(source(project), relative))
  html = html.replace(path, name)
}
for (const range of ['cyrillic', 'latin']) {
  const name = 'art/russo-one-' + range + '-400-normal.woff2'
  files[name] = await readFile(join(root, name))
  html = html.replace('./' + name, name)
}
const license = 'art/Russo-One-LICENSE.txt'
files[license] = await readFile(join(root, license))
for (const [_, link] of html.matchAll(/(?:href="|src="|url\(')([^"']+)/g)) {
  if (!link.startsWith('data:')) assert.ok(link in files, link)
}
files['index.html'] = Buffer.from(html)
await writeFile(
  join(external || root, 'Arcade.zip'),
  zipSync(files, { level: 8, mtime: new Date(2026, 0, 1) })
)
