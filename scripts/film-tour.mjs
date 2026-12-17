// node --import tsx scripts/film-tour.mjs [tour.json] [output.mp4]
// Advance the same camera as the booking page by exactly one frame per draw.
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { build } from 'vite'
import { chromium } from 'playwright'
import { reception, greeting } from '../src/tour/space.ts'
import { planRoute } from '../src/tour/route.ts'
import { rideFrom } from '../src/tour/useScrollTour.ts'
import { flight } from '../src/tour/flight.ts'

const [source = '301-tour.json', output = 'output/301-flight.mp4'] = process.argv.slice(2)
const given = JSON.parse(await readFile(source, 'utf8'))
const { data, guide, desk } = reception(given)
const route = planRoute(data)
if (!route) throw Error('No clear path through the rooms')
const ride = flight(rideFrom(greeting(data, guide, desk), route), data)
const fps = 30
const frames = Math.ceil((ride.duration + 1) * fps)
const result = await build({
  configFile: false,
  publicDir: false,
  logLevel: 'warn',
  build: { lib: { entry: 'src/tour/lookdev.ts', formats: ['iife'], name: 'Lookdev' }, write: false },
})
const script = (Array.isArray(result) ? result[0] : result).output.find((item) => item.isEntry).code
const browser = await chromium.launch({
  ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : { channel: 'chrome' }),
  args: ['--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
  page.on('pageerror', (e) => console.error(e.message))
  await page.route('http://film.local/**', (r) =>
    r.fulfill(
      r.request().url().endsWith('/api/works')
        ? { json: [] }
        : {
            contentType: 'text/html',
            body: '<!doctype html><style>body{margin:0}canvas{width:100vw;height:100vh;display:block}</style><canvas></canvas>',
          },
    ),
  )
  await page.goto('http://film.local/')
  await page.addScriptTag({ content: script })
  await page.evaluate(([d, items]) => window.lookdev.open(d, true, items), [data, given.furniture])
  const draw = async (t) =>
    Buffer.from(
      await page.evaluate((pose) => {
        window.lookdev.view(pose)
        return document.querySelector('canvas').toDataURL('image/jpeg', 0.96).split(',')[1]
      }, ride.sample(t)),
      'base64',
    )
  await mkdir(dirname(output), { recursive: true })
  if (process.env.FILM_PROOF) {
    await mkdir('test-results/flight', { recursive: true })
    for (let i = 0; i < 20; i++)
      await writeFile('test-results/flight/' + i + '.jpg', await draw((i * ride.duration) / 19))
  } else {
    const ff = spawn(
      'ffmpeg',
      [
        '-loglevel',
        'error',
        '-y',
        '-f',
        'image2pipe',
        '-framerate',
        String(fps),
        '-c:v',
        'mjpeg',
        '-i',
        'pipe:0',
        '-c:v',
        'libx264',
        '-preset',
        'fast',
        '-crf',
        '16',
        '-pix_fmt',
        'yuv420p',
        '-movflags',
        '+faststart',
        output,
      ],
      { stdio: ['pipe', 'inherit', 'inherit'] },
    )
    const done = once(ff, 'close')
    const start = Date.now()
    try {
      for (let i = 0; i < frames; i++) {
        if (!ff.stdin.write(await draw(i / fps))) await once(ff.stdin, 'drain')
        if (i % 100 === 0) console.log(i, '/', frames, Math.round((Date.now() - start) / 1000), 's')
      }
    } finally {
      ff.stdin.end()
    }
    if ((await done)[0] !== 0) throw Error('Encoding failed')
  }
} finally {
  await browser.close()
}
