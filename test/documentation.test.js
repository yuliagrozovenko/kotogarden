import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFile, stat } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'

test('Черновик карточки Android совпадает с версией проекта и кодом сборки', async () => {
  const pkg = JSON.parse(await readFile('package.json', 'utf8'))
  const listing = JSON.parse(await readFile('promo/rustore/listing.json', 'utf8'))
  const build = await readFile('scripts/android_apk.py', 'utf8')
  assert.equal(listing.versionName, pkg.version)
  assert.equal(listing.versionCode, Number(build.match(/^CODE = (\d+)$/m)?.[1]))
})

test('локальные ссылки и изображения в Markdown ведут в существующее дерево проекта', async () => {
  const files = execFileSync('git', ['ls-files', '-z', '*.md'], { encoding: 'utf8' })
    .split('\0')
    .filter(Boolean)
  assert.ok(files.includes('README.md') && files.includes('PUBLISHING.md'))
  let checked = 0
  for (const file of files) {
    const body = await readFile(file, 'utf8')
    for (const match of body.matchAll(/\[[^\]\n]+\]\(([^ )\n]+)\)/g)) {
      const url = match[1]
      // Не обращаемся к кабинетам и внешним URL. Якоря не проверяются как файлы.
      if (/^(?:[a-z][\w+.-]*:|\/|#)/i.test(url)) continue
      const path = decodeURIComponent(url.split(/[?#]/, 1)[0])
      assert.ok(await stat(resolve(dirname(file), path)).catch(() => undefined), file + ': ' + url)
      checked++
    }
  }
  assert.ok(checked > 0)
})

test('команды из README объявлены в package.json, прямые зависимости зафиксированы lock-файлом', async () => {
  const pkg = JSON.parse(await readFile('package.json', 'utf8'))
  const lock = JSON.parse(await readFile('package-lock.json', 'utf8'))
  const doc = await readFile('README.md', 'utf8')
  for (const [, cmd] of doc.matchAll(/\bnpm run ([\w:-]+)/g)) assert.ok(Object.hasOwn(pkg.scripts, cmd), cmd)
  for (const group of ['dependencies', 'devDependencies']) {
    assert.deepEqual(lock.packages[''][group], pkg[group])
    for (const name of Object.keys(pkg[group])) {
      const dep = lock.packages['node_modules/' + name]
      assert.ok(dep?.version && dep.integrity, name)
    }
  }
})
