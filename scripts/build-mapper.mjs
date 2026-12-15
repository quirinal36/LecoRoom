import { mkdir, writeFile } from 'node:fs/promises'
import { build } from 'vite'

// A local, double-clickable tool. No import of the room photos in the public booking bundle.
for (const [name, entry, title] of [
  ['mapper', 'src/mapper/main.tsx', '공간 편집'],
  ['tour', 'src/tour/standalone.tsx', '공간 투어'],
]) {
  const result = await build({
    configFile: false,
    publicDir: false,
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    build: {
      lib: { entry, formats: ['iife'], name: 'LecoRoom' },
      write: false,
      rolldownOptions: {
        onLog(level, log, handler) {
          if (log.code === 'MODULE_LEVEL_DIRECTIVE' && log.message.includes('use client')) return
          handler(level, log)
        },
      },
    },
  })
  const { output } = Array.isArray(result) ? result[0] : result
  const code = output.find((item) => item.type === 'chunk' && item.isEntry).code
  const css = output.find((item) => item.fileName.endsWith('.css')).source
  const page = `<!doctype html>
<html lang="ko">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>301호 ${title} · LecoRoom</title>
  <link href="../node_modules/pretendard/dist/web/variable/pretendardvariable.css" rel="stylesheet">
  <style>${css}</style>
</head>
<body>
  <div id="root"></div>
  <script>${code.replace(/<\/script/gi, '<\\/script')}</script>
</body>
</html>`
  await mkdir('output', { recursive: true })
  await writeFile('output/301-' + name + '.html', page)
  console.log('Open output/301-' + name + '.html')
}
