// Photographs the tour's room from the poses of the reference photos, so that a change to
// its look can be judged against them and against the shots taken before the change.
//   node scripts/lookdev.mjs <name> [--day] [--moved] [poses.json]
// writes test-results/lookdev/<name>-<pose>.png. The arrangement is 301-tour.json, the one the
// light is baked for; with --moved a desk stands a little off its place, as after a rearrangement,
// and the room has to do without the bake. Set CHROMIUM_PATH to a full Chromium to draw with the
// graphics card.
// It also writes test-results/lookdev/walk.html, the whole tour with that arrangement, to walk
// through in a browser: as it is, or with ?look=day after the address for the afternoon.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { build } from 'vite'
import { chromium } from 'playwright'

const options = process.argv.slice(2)
const day = options.includes('--day')
const moved = options.includes('--moved')
const [name = 'shot', poses = '301-cameras (2).json'] = options.filter((o) => !o.startsWith('--'))
const out = 'test-results/lookdev'
const data = JSON.parse(await readFile('301-tour.json', 'utf8'))
const { cameras } = JSON.parse(await readFile(poses, 'utf8'))
const { west2, north2, west3 } = data.layout
const inRoom2 = (c) => c.x >= west2 && c.y >= north2
const inRoom3 = (c) => c.x >= west3 && c.y < north2
// The photos taken in rooms 2 and 3, and where the tour itself first stands in room 2.
const shots = [
  ...cameras.filter((c) => inRoom2(c) || inRoom3(c)),
  { id: 'tour', x: west2 + 0.89, y: north2 + 1.81, heading: 101, height: 1.56, pitch: -12, hfov: 88 },
  // The same corner through a longer lens held level, as a photographer would frame the room.
  { id: 'framed', x: west2 + 0.5, y: north2 + 0.55, heading: 127, height: 1.32, pitch: -3, hfov: 66 },
  // Close enough to judge the furniture, and at the glass to judge the street.
  { id: 'desk', x: west2 + 3.56, y: north2 + 3.23, heading: 338, height: 1.28, pitch: -30, hfov: 62 },
  { id: 'chair', x: west2 + 3.44, y: north2 + 1.93, heading: 325, height: 1.05, pitch: -18, hfov: 62 },
  { id: 'window', x: west2 + 4.54, y: north2 + 2.68, heading: 95, height: 1.5, pitch: -4, hfov: 80 },
  // Where the street was photographed from and as wide, then from the middle of the room and its far side.
  { id: 'out', x: west2 + 6.2, y: north2 + 2.48, heading: 101.5, height: 1.5, pitch: 3.9, hfov: 103.5 },
  { id: 'across', x: west2 + 2.6, y: north2 + 2.9, heading: 100, height: 1.5, pitch: 0, hfov: 70 },
  { id: 'south', x: west2 + 3.2, y: north2 + 1.0, heading: 138, height: 1.5, pitch: -2, hfov: 76 },
  // Out of the south window, past where the photographs end, and down at the foot of the building.
  { id: 'southwin', x: west2 + 1.6, y: north2 + 2.2, heading: 172, height: 1.5, pitch: -2, hfov: 80 },
  { id: 'down', x: west2 + 5.6, y: north2 + 2.0, heading: 70, height: 1.6, pitch: -14, hfov: 90 },
  // Room 3: out of its windows, north along the street past where the photographs end, and the
  // length of the room from its door.
  { id: 'a-out', x: 12.6, y: 2.0, heading: 92, height: 1.5, pitch: 2, hfov: 100 },
  { id: 'a-north', x: 12.5, y: 3.6, heading: 40, height: 1.5, pitch: 0, hfov: 80 },
  { id: 'a-room', x: 5.4, y: 2.4, heading: 86, height: 1.5, pitch: -6, hfov: 84 },
]

async function bundle(entry) {
  const result = await build({
    configFile: false,
    publicDir: false,
    logLevel: 'warn',
    define: { 'process.env.NODE_ENV': JSON.stringify('production'), __TOUR__: JSON.stringify(data) },
    build: { lib: { entry, formats: ['iife'], name: 'Lookdev' }, write: false },
  })
  const { output } = Array.isArray(result) ? result[0] : result
  const script = output.find((item) => item.type === 'chunk' && item.isEntry).code
  return {
    script: `<script>${script.replace(/<\/script/gi, '<\\/script')}</script>`,
    css: output.find((item) => item.fileName.endsWith('.css'))?.source ?? '',
  }
}
await mkdir(out, { recursive: true })
const page = out + '/' + name + '.html'
await writeFile(
  page,
  `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;height:100%;background:#000}
canvas{display:block;width:100vw;height:100vh}</style><canvas></canvas>
${(await bundle('src/tour/lookdev.ts')).script}`,
)
const walk = await bundle('src/tour/lookdev-walk.tsx')
await writeFile(
  out + '/walk.html',
  `<!doctype html><html lang="ko"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>301호 투어 · 전후 비교</title>
<link href="../../node_modules/pretendard/dist/web/variable/pretendardvariable.css" rel="stylesheet">
<style>${walk.css}</style><div id="root"></div>${walk.script}</html>`,
)

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'],
})
try {
  const p = await browser.newPage({ viewport: { width: 1600, height: 900 } })
  p.on('pageerror', (e) => console.error('page error:', e.message))
  p.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && console.error(m.text()))
  await p.goto(pathToFileURL(page).href)
  const desk = data.furniture.find((f) => f.kind === 'desk')
  const furniture = data.furniture.map((f) => (moved && f === desk ? { ...f, x: f.x + 0.01 } : f))
  await p.evaluate(([d, day]) => window.lookdev.open(d, day), [{ ...data, furniture }, day])
  for (const shot of shots) {
    await p.evaluate((c) => window.lookdev.view(c), shot)
    await p.locator('canvas').screenshot({ path: `${out}/${name}-${shot.id}.png` })
    const ms = await p.evaluate((c) => window.lookdev.bench(c), shot)
    console.log(`${name}-${shot.id}.png  ${ms.toFixed(1)} ms a frame`)
  }
  console.log(
    await p.evaluate(() => {
      const gl = document.createElement('canvas').getContext('webgl2')
      const info = gl.getExtension('WEBGL_debug_renderer_info')
      return 'drawn by ' + (info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'an unnamed renderer')
    }),
  )
} finally {
  await browser.close()
}
