import assert from 'node:assert/strict'

// SHA архива не обнаружит ошибку сборщика, если ведомость создана из того же устаревшего ZIP.
// Список обязательных путей проверяет вызывающий код; их содержимое сверяем независимо со снимком проекта.
export async function checkServerSources(files, source) {
  for (const [path, content] of Object.entries(files)) {
    if (path === 'package.json') {
      // Манифест закрытого сервера генерируется отдельно: браузерные зависимости ему не нужны.
      assert.deepEqual(JSON.parse(Buffer.from(content).toString('utf8')), {
        name: 'kotogarden-server',
        private: true,
        type: 'module',
        engines: { node: '>=24' },
        scripts: { start: 'node --env-file-if-exists=.env.orders server/index.js' },
      })
    } else {
      assert.ok(content.length && Buffer.from(content).equals(await source(path)), 'Серверный ZIP: ' + path)
    }
  }
}
