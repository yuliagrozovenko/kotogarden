import { defineConfig, loadEnv } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'
export default defineConfig(({ mode }) => ({
  base: './',
  server: { allowedHosts: [loadEnv(mode, process.cwd(), 'GAME_').GAME_HOST].filter(Boolean) },
  plugins: [
    ...(mode === 'offline' ? [viteSingleFile()] : []),
    {
      name: 'yandex-sdk',
      transformIndexHtml(html) {
        if (mode === 'production' || mode === 'site') {
          html = html.replace('<head>', '<head>\n    <meta name="format-detection" content="telephone=no" />')
        }
        return html.replace(
          '<!-- platform -->',
          mode.startsWith('yandex') ? '<script src="/sdk.js"></script>' : ''
        )
      },
    },
  ],
  build: { chunkSizeWarningLimit: 700, target: 'es2022' },
}))
