import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'

export default defineConfig({
  build: {
    reportCompressedSize: false,
    rolldownOptions: {
      onLog(level, log, handler) {
        // Lucide's server-component markers have no effect in this client-only bundle.
        if (log.code === 'MODULE_LEVEL_DIRECTIVE' && log.message.includes('use client')) return
        handler(level, log)
      },
    },
  },
  plugins: [
    {
      name: 'pretendard-assets',
      generateBundle() {
        const fonts = {
          'Pretendard-Regular.ttf': 'public/static/alternative/Pretendard-Regular.ttf',
          'LICENSE.txt': 'LICENSE.txt',
        }
        for (const [name, file] of Object.entries(fonts)) {
          this.emitFile({
            type: 'asset',
            fileName: 'fonts/' + name,
            source: readFileSync('node_modules/pretendard/dist/' + file),
          })
        }
      },
    },
  ],
})
