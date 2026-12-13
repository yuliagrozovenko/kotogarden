import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'
export default defineConfig(({mode})=>({
  base:'./',
  plugins:[
    ...(mode==='offline'?[viteSingleFile()]:[]),
    {name:'yandex-sdk',transformIndexHtml(html) {
      return html.replace('<!-- platform -->',mode.startsWith('yandex') ? '<script src="/sdk.js"></script>' : '')
    }}
  ],
  build: {chunkSizeWarningLimit:700, target:'es2022'}
}))
