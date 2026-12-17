import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'

export default defineConfig({
  build: {
    reportCompressedSize: false,
    rolldownOptions: {
      // tour-embed.html: the tour alone, for other Let's Coding sites to frame.
      input: { main: 'index.html', 'tour-embed': 'tour-embed.html' },
      // Keep the large, stable renderer modules cacheable across changes to
      // the tour UI. Both groups are reached only by the lazy tour entry.
      output: {
        codeSplitting: {
          groups: [
            { name: 'three-core', test: /three\.core\.js$/ },
            { name: 'three-webgl', test: /three\.module\.js$/ },
          ],
        },
      },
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
