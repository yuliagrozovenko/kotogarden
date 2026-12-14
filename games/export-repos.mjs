import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import { zipSync } from 'fflate'
import { projects } from './projects.mjs'

// Never run a history rewrite in the input repository or an existing checkout.
const source = realpathSync(resolve(import.meta.dirname, '..'))
function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
}
const input = (...args) => git(source, ...args)
function exportRepository(project, output, revision) {
  const { name, dir } = project
  const prefix = relative(source, resolve(import.meta.dirname, dir))
    .split(sep)
    .join('/')
  const destination = join(output, name)
  input('clone', '-q', '--no-local', '--no-tags', '--single-branch', '--branch', 'main', source, destination)
  const run = (...args) => git(destination, ...args)
  assert.equal(realpathSync(run('rev-parse', '--absolute-git-dir')), join(destination, '.git'))
  assert.equal(run('rev-parse', 'HEAD'), revision)
  if (prefix) {
    run('filter-repo', '--subdirectory-filter', prefix)
    // The exported tree must be identical to the original subdirectory, including dotfiles.
    assert.equal(run('rev-parse', 'HEAD^{tree}'), input('rev-parse', revision + ':' + prefix))
  } else {
    run(
      'filter-repo',
      '--invert-paths',
      '--path',
      'games/',
      '--replace-text',
      join(import.meta.dirname, 'kotogarden.rules')
    )
    const listing = input('ls-tree', revision)
      .split('\n')
      .filter((line) => !/\t(games|README\.md)$/.test(line))
    assert.deepEqual(
      run('ls-tree', 'HEAD')
        .split('\n')
        .filter((line) => !line.endsWith('\tREADME.md')),
      listing
    )
    const expected = input('show', revision + ':README.md').replace(
      /<!-- arcade:start -->[\s\S]*?<!-- arcade:end -->\r?\n\r?\n/,
      ''
    )
    assert.equal(run('show', 'HEAD:README.md'), expected)
    assert.ok(!expected.includes('](games/'))
  }
  assert.equal(run('remote'), '')
  assert.equal(run('branch', '--show-current'), 'main')
  assert.equal(run('status', '--porcelain'), '')
  assert.equal(JSON.parse(readFileSync(join(destination, 'package.json'), 'utf8')).name, name)
  const bundle = join(output, 'bundles', name + '.bundle')
  run('bundle', 'create', bundle, 'refs/heads/main', 'HEAD')
  run('bundle', 'verify', bundle)
  const head = run('rev-parse', 'HEAD')
  const count = Number(run('rev-list', '--count', 'HEAD'))
  console.log(name, head, '· коммитов', count)
  return { name, head, count, bundle: basename(bundle) }
}

function main() {
  assert.equal(process.argv.length, 3, 'Укажите новую папку вне репозитория, например ../game-repos')
  const target = resolve(process.argv[2])
  const output = join(realpathSync(dirname(target)), basename(target))
  assert.ok(output !== source && !output.startsWith(source + sep), 'Выберите папку вне исходного проекта')
  assert.equal(input('rev-parse', '--is-shallow-repository'), 'false', 'Нужна полная история')
  assert.equal(input('branch', '--show-current'), 'main', 'Переключитесь на main')
  assert.equal(input('status', '--porcelain'), '', 'В рабочей папке есть несохранённые в Git изменения')
  input('filter-repo', '--version')
  const revision = input('rev-parse', 'HEAD')
  // Non-recursive creation deliberately fails on a second run with the same destination.
  mkdirSync(output)
  const bundles = join(output, 'bundles')
  mkdirSync(bundles)
  const repositories = projects.map((p) => exportRepository(p, output, revision))
  const files = {}
  for (const { bundle } of repositories) files[bundle] = readFileSync(join(bundles, bundle))
  files['manifest.json'] = Buffer.from(JSON.stringify({ revision, repositories }, null, 2) + '\n')
  files['README.md'] = readFileSync(join(import.meta.dirname, 'SPLIT.md'))
  const checks = Object.entries(files).map(
    ([name, data]) => createHash('sha256').update(data).digest('hex') + '  ' + name
  )
  files['SHA256SUMS.txt'] = Buffer.from(checks.join('\n') + '\n')
  for (const name of ['manifest.json', 'README.md', 'SHA256SUMS.txt'])
    writeFileSync(join(bundles, name), files[name])
  writeFileSync(
    join(output, 'GameRepositories.zip'),
    zipSync(files, { level: 0, mtime: new Date(2026, 0, 1) })
  )
  console.log('Готово', output)
}
main()
