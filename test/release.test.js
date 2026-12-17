import test from 'node:test'
import assert from 'node:assert/strict'
import { checkServerSources } from '../scripts/release-server.mjs'

test('архив сервера сверяется с текущим исходником, даже если сам ZIP цел', async () => {
  const path = 'server/web.js'
  const source = async () => Buffer.from('текущая версия')
  await checkServerSources({ [path]: await source() }, source)
  await assert.rejects(
    checkServerSources({ [path]: Buffer.from('прежняя версия') }, source),
    /server\/web\.js/
  )
})

test('серверный манифест не может случайно взять команду запуска веб-клиента', async () => {
  const client = { name: 'kotogarden', scripts: { dev: 'vite' } }
  await assert.rejects(
    checkServerSources({ 'package.json': Buffer.from(JSON.stringify(client)) }, () => {}),
    {
      code: 'ERR_ASSERTION',
    }
  )
})
