import * as T from 'three'
import type { Fixture } from './furniture'

// What the screens in the room show. The computers are on, each showing the works page of
// Let's Coding Lounge as it stands now, a page further along than its neighbour; the big
// screens are off, a dark glass that mirrors the room.

type Work = { title: string; category: string; thumbnail: string }
type Shown = Work & { picture?: HTMLImageElement }

const labels: Record<string, string> = {
  web_game: '웹 게임',
  website: '웹사이트',
  roblox: '로블록스',
  scratch: '블록 코딩',
  story: '스토리',
  pygame: '파이게임',
}
// Monitors next to each other show different pages; one canvas each.
const pages = 4
const perPage = 6
const width = 1024,
  height = 598
// How often the works are fetched again, and how often each monitor turns to its next page.
const refetch = 5 * 60_000,
  turn = 45_000
const sans = 'Pretendard, "Malgun Gothic", "Apple SD Gothic Neo", sans-serif'

// One copy of the works and their pictures for every room drawn, fetched again once stale.
let loaded: { at: number; works: Promise<Shown[]> } | undefined
function fetchWorks() {
  if (loaded && Date.now() - loaded.at < refetch) return loaded.works
  const works = fetch('/api/works')
    .then((res) => (res.ok ? (res.json() as Promise<Work[]>) : []))
    .then((list) =>
      Promise.all(
        list.map(
          (work) =>
            new Promise<Shown>((done) => {
              const picture = new Image()
              picture.crossOrigin = 'anonymous'
              picture.onload = () => done({ ...work, picture })
              picture.onerror = () => done(work)
              picture.src = work.thumbnail
            }),
        ),
      ),
    )
    .catch(() => [] as Shown[])
  loaded = { at: Date.now(), works }
  return works
}

function paint(g: CanvasRenderingContext2D, works: Shown[], first: number) {
  const text = (x: number, y: number, label: string, color: string, font: string, room = Infinity) => {
    g.fillStyle = color
    g.font = font + ' ' + sans
    let line = label
    if (g.measureText(line).width > room) {
      while (line.length > 1 && g.measureText(line + '…').width > room) line = line.slice(0, -1)
      line += '…'
    }
    g.fillText(line, x, y)
  }
  const box = (x: number, y: number, w: number, h: number, color: string, radius = 0) => {
    g.fillStyle = color
    g.beginPath()
    g.roundRect(x, y, w, h, radius)
    g.fill()
  }
  g.fillStyle = '#ffffff'
  g.fillRect(0, 0, width, height)
  // The lounge's header and the heading of its list.
  text(28, 40, "Let's Coding", '#15171c', '700 25px')
  g.font = '700 25px ' + sans
  text(30 + g.measureText("Let's Coding").width, 40, 'Lounge', '#f25f5c', '700 25px')
  box(904, 16, 92, 36, '#15171c', 7)
  text(926, 40, '로그인', '#ffffff', '600 17px')
  box(0, 66, width, 1.5, '#ebedf0')
  text(28, 108, '전체', '#15171c', '800 26px')
  box(890, 86, 106, 32, '#ffffff', 7)
  g.strokeStyle = '#dfe2e6'
  g.lineWidth = 1.5
  g.stroke()
  text(906, 108, '최신순  ⌄', '#4a4f57', '500 15px')
  // Three works across and two down, as the lounge lays them out.
  const gap = 20,
    card = (width - 56 - 2 * gap) / 3,
    tall = card * 0.5625
  for (let i = 0; i < perPage; i++) {
    const x = 28 + (i % 3) * (card + gap),
      y = 128 + Math.floor(i / 3) * (tall + 62)
    const work = works.length ? works[(first + i) % works.length] : undefined
    const picture = work?.picture
    if (picture) {
      // Cropped to fill, as a thumbnail is.
      const scale = Math.max(card / picture.width, tall / picture.height)
      const w = card / scale,
        h = tall / scale
      g.save()
      g.beginPath()
      g.roundRect(x, y, card, tall, 6)
      g.clip()
      g.drawImage(picture, (picture.width - w) / 2, (picture.height - h) / 2, w, h, x, y, card, tall)
      g.restore()
    } else box(x, y, card, tall, '#eef0f3', 6)
    if (!work) {
      box(x, y + tall + 16, card * 0.6, 16, '#eef0f3', 4)
      continue
    }
    const label = labels[work.category] ?? '작품'
    g.font = '700 14px ' + sans
    box(x, y, g.measureText(label).width + 18, 24, '#22b455', 4)
    text(x + 9, y + 17, label, '#ffffff', '700 14px')
    text(x, y + tall + 32, work.title, '#15171c', '600 21px', card)
  }
}

export function screens(
  items: Fixture[],
  look: {
    // The room's mirror image, for the dark glass when the day look does not bring its own.
    reflections?: T.Texture
    day?: boolean
    // Draws the room again once a screen has changed, while the page still shows it.
    redraw: () => void
    closed: () => boolean
  },
) {
  const group = new T.Group()
  const place = (f: Fixture) => {
    const monitor = f.kind === 'monitor'
    const h = monitor ? 0.8 : 0.48
    const front = (monitor ? 0.12 : 0.19) * 0.51
    return new T.Matrix4()
      .makeRotationY((-f.angle * Math.PI) / 180)
      .setPosition(f.x, f.z, f.y)
      .multiply(
        new T.Matrix4()
          .makeScale(f.width * 0.947, f.height * h * 0.88, 1)
          .setPosition(0, f.height * (1 - h * 0.49), f.depth * front),
      )
  }
  function instances(list: Fixture[], material: T.Material) {
    const mesh = new T.InstancedMesh(new T.PlaneGeometry(), material, list.length)
    mesh.userData.ids = list.map((f) => f.id)
    list.forEach((f, i) => mesh.setMatrixAt(i, place(f)))
    group.add(mesh)
  }

  // The big screens, switched off: black glass that mirrors the windows and the lamps.
  const displays = items.filter((f) => f.kind === 'display')
  if (displays.length)
    instances(
      displays,
      new T.MeshStandardMaterial({
        color: 0x050608,
        roughness: 0.07,
        metalness: 0,
        ...(look.day || !look.reflections ? {} : { envMap: look.reflections, envMapIntensity: 1.6 }),
      }),
    )

  const monitors = items.filter((f) => f.kind === 'monitor')
  if (!monitors.length) return group
  const canvases = Array.from({ length: pages }, () => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const texture = new T.CanvasTexture(canvas)
    texture.colorSpace = T.SRGBColorSpace
    texture.anisotropy = 4
    return { g: canvas.getContext('2d')!, texture }
  })
  canvases.forEach(({ texture }, page) =>
    instances(
      monitors.filter((_, i) => i % pages === page),
      new T.MeshBasicMaterial({ map: texture, toneMapped: false }),
    ),
  )
  let works: Shown[] = [],
    step = 0
  function show() {
    canvases.forEach(({ g, texture }, page) => {
      paint(g, works, (step * pages + page) * perPage)
      texture.needsUpdate = true
    })
  }
  show()
  // Gone once the page is closed or the room has been built again without these screens.
  const gone = () => {
    let top: T.Object3D = group
    while (top.parent) top = top.parent
    return look.closed() || !(top instanceof T.Scene)
  }
  // Fresh works now and then, and a new page on every monitor in between.
  const refresh = () =>
    fetchWorks().then((list) => {
      if (gone()) return
      works = list
      show()
      look.redraw()
    })
  void refresh()
  let since = 0
  const timer = window.setInterval(() => {
    if (gone()) return clearInterval(timer)
    since += turn
    step++
    if (since >= refetch) {
      since = 0
      void refresh()
    } else {
      show()
      look.redraw()
    }
  }, turn)
  return group
}
