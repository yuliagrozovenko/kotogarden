import { build } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { readFile, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

for (const mode of ['rustore', 'rustore-demo']) {
  const outDir = 'dist/' + mode
  await build({
    configFile: false,
    mode,
    base: './',
    plugins: [viteSingleFile()],
    logLevel: 'warn',
    build: { outDir, emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 700 },
  })
  const icon = 'data:image/svg+xml;base64,' + (await readFile('src/art/paw.svg')).toString('base64')
  const file = outDir + '/index.html'
  const licenses = await Promise.all(
    ['three', '@fontsource/nunito'].map(
      async (name) => name + '\n' + (await readFile('node_modules/' + name + '/LICENSE', 'utf8'))
    )
  )
  const guard = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'">
 <script>
 window.setTimeout(function(){
 var box=document.getElementById('loading')
 if(box && !box.hidden)box.textContent='Не удалось открыть «Котосад». Обновите Android System WebView и перезапустите игру.'
 },20000)
 </script>`
  let html = (await readFile(file, 'utf8'))
    .replace(/href="\.\/paw-[^"]+svg"/, 'href="' + icon + '"')
    .replace('<head>', '<head>' + guard)
  html += '\n<!--\n' + licenses.join('\n\n').replaceAll('--', '- -') + '\n-->'
  assert.ok(
    html.includes('kotoAndroid') &&
      html.includes('Content-Security-Policy') &&
      html.includes('Android System WebView')
  )
  assert.equal(html.includes('Демо · без списаний'), mode === 'rustore-demo')
  for (const marker of [
    'vk-connect',
    'VKWebAppShowOrderBox',
    'YaGames',
    '/sdk.js',
    'web-session',
    'auth.robokassa.ru',
    '/api/game/',
    'oauth-start',
    '<script src=',
    'href="./',
    'src="./',
  ])
    assert.ok(!html.includes(marker), mode + ': ' + marker)
  await writeFile(file, html)
  console.log(mode + ' · автономная сборка ' + Buffer.byteLength(html) + ' Б')
}
