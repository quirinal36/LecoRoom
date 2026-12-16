import * as T from 'three'
import type { Fixture } from '../mapper/furniture'

// The same numbers every time, so the stone looks the same on every visit.
function dice(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }
}

// Polished white marble with grey veins and the odd thread of gold.
function marble() {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 512
  const pen = canvas.getContext('2d')!
  const random = dice(301)
  pen.fillStyle = '#e6e2da'
  pen.fillRect(0, 0, 1024, 512)
  // Clouds under the surface first, then the veins that cross them.
  for (let i = 0; i < 26; i++) {
    const x = random() * 1024,
      y = random() * 512,
      r = 60 + random() * 160
    const cloud = pen.createRadialGradient(x, y, 0, x, y, r)
    cloud.addColorStop(0, random() < 0.5 ? '#b9b6b230' : '#ffffff40')
    cloud.addColorStop(1, '#ffffff00')
    pen.fillStyle = cloud
    pen.fillRect(x - r, y - r, r * 2, r * 2)
  }
  pen.lineCap = 'round'
  for (let i = 0; i < 20; i++) {
    const gold = i % 6 === 5
    let x = random() * 1024,
      y = -20,
      lean = (random() - 0.5) * 1.6
    let width = gold ? 1.6 : 1 + random() * 4.5
    pen.strokeStyle = gold ? '#b08a4299' : `rgba(84,86,94,${0.22 + random() * 0.3})`
    while (y < 532 && width > 0.3) {
      lean += (random() - 0.5) * 0.5
      const nx = x + lean * 22,
        ny = y + 12 + random() * 20
      pen.lineWidth = width
      pen.beginPath()
      pen.moveTo(x, y)
      pen.lineTo(nx, ny)
      pen.stroke()
      // A vein now and then throws a thinner one off to the side.
      if (random() < 0.07) {
        pen.lineWidth = width * 0.4
        pen.beginPath()
        pen.moveTo(x, y)
        pen.lineTo(x + (random() - 0.5) * 160, y + 40 + random() * 70)
        pen.stroke()
      }
      x = nx
      y = ny
      width *= 0.985
    }
  }
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  texture.anisotropy = 8
  return texture
}

// A pool of light that fades to nothing at its edge, in the given colour.
function pool(color: string) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const pen = canvas.getContext('2d')!
  const fade = pen.createRadialGradient(64, 64, 2, 64, 64, 64)
  fade.addColorStop(0, color)
  fade.addColorStop(1, '#0000')
  pen.fillStyle = fade
  pen.fillRect(0, 0, 128, 128)
  return new T.CanvasTexture(canvas)
}

// The words on the front of the desk, in brass.
function plaque() {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 384
  const pen = canvas.getContext('2d')!
  const brass = pen.createLinearGradient(0, 60, 0, 330)
  brass.addColorStop(0, '#f6e3ae')
  brass.addColorStop(0.5, '#d2ac62')
  brass.addColorStop(1, '#a8823f')
  pen.fillStyle = pen.strokeStyle = brass
  pen.textAlign = 'center'
  pen.textBaseline = 'middle'
  pen.font = "500 112px 'Cormorant Garamond', 'Times New Roman', Georgia, serif"
  pen.letterSpacing = '26px'
  pen.fillText('CONCIERGE', 512 + 13, 150)
  pen.lineWidth = 3
  for (const side of [-1, 1]) {
    pen.beginPath()
    pen.moveTo(512 + side * 70, 244)
    pen.lineTo(512 + side * 330, 244)
    pen.stroke()
  }
  pen.beginPath()
  pen.moveTo(512, 230)
  pen.lineTo(526, 244)
  pen.lineTo(512, 258)
  pen.lineTo(498, 244)
  pen.closePath()
  pen.fill()
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

// A hotel concierge's desk: fluted walnut between marble ends, under a marble top trimmed in brass.
// It stands on the floor about its own middle; local +Z is the side guests walk up to.
// `changed` is called once the house badge on its front has arrived.
export function buildCounter(
  { width, depth, height }: Pick<Fixture, 'width' | 'depth' | 'height'>,
  reflections: T.Texture,
  changed?: () => void,
) {
  // Widened, the desk gets more reeds, not fatter ones. Below the size its parts need, it shrinks whole.
  const W = Math.max(1.2, width),
    D = Math.max(0.4, depth),
    H = Math.max(0.9, height)
  const group = new T.Group()
  group.scale.set(width / W, height / H, depth / D)
  const stoneMap = marble()
  const shiny = { envMap: reflections }
  const stone = new T.MeshStandardMaterial({
    map: stoneMap,
    // The lobby is bright: left white, the stone burns out and loses its veins.
    color: 0xbdbdbd,
    roughness: 0.14,
    envMapIntensity: 0.45,
    ...shiny,
  })
  const brass = new T.MeshStandardMaterial({
    color: 0xc9a157,
    metalness: 1,
    roughness: 0.24,
    envMapIntensity: 1.5,
    ...shiny,
  })
  const walnut = new T.MeshStandardMaterial({
    color: 0x4a2c19,
    roughness: 0.42,
    envMapIntensity: 0.5,
    ...shiny,
  })
  const lacquer = new T.MeshStandardMaterial({
    color: 0x14110f,
    roughness: 0.16,
    envMapIntensity: 1.2,
    ...shiny,
  })
  const leather = new T.MeshStandardMaterial({ color: 0x4a1418, roughness: 0.6 })
  const emerald = new T.MeshStandardMaterial({
    color: 0x0c5a3c,
    roughness: 0.18,
    emissive: 0x0a3a26,
    envMapIntensity: 1.4,
    ...shiny,
  })
  const warm = new T.MeshBasicMaterial({ color: 0xffd9a0, toneMapped: false })

  function add(geometry: T.BufferGeometry, material: T.Material, x: number, y: number, z: number) {
    const mesh = new T.Mesh(geometry, material)
    mesh.position.set(x, y, z)
    mesh.castShadow = mesh.receiveShadow = true
    group.add(mesh)
    return mesh
  }
  const box = (w: number, h: number, d: number, material: T.Material, x: number, y: number, z: number) =>
    add(new T.BoxGeometry(w, h, d), material, x, y, z)
  const post = (r: number, h: number, material: T.Material, x: number, y: number, z: number) =>
    add(new T.CylinderGeometry(r, r, h, 24), material, x, y, z)

  const slab = 0.04,
    front = D / 2,
    inner = W - slab * 2,
    toe = 0.09
  // Marble: a slab down each end and one across the top, a finger proud of the front.
  for (const side of [-1, 1]) box(slab, H - slab, D, stone, (side * (W - slab)) / 2, (H - slab) / 2, 0)
  box(W + 0.03, slab, D + 0.05, stone, 0, H - slab / 2, 0.015)
  // The brass line the top seems to rest on.
  box(inner, 0.012, D - 0.02, brass, 0, H - slab - 0.006, 0.004)

  // The front wall, set back above a brass plinth that light spills out from under.
  box(inner, H - slab - toe, 0.05, walnut, 0, (H - slab + toe) / 2, front - 0.045)
  box(inner, toe, 0.03, brass, 0, toe / 2, front - 0.1)
  box(inner - 0.04, 0.012, 0.012, warm, 0, toe - 0.008, front - 0.075).castShadow = false
  const spill = new T.Mesh(
    new T.PlaneGeometry(inner, 0.7),
    new T.MeshBasicMaterial({
      map: pool('#ffcf8a66'),
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      toneMapped: false,
    }),
  )
  spill.rotation.x = -Math.PI / 2
  spill.position.set(0, 0.006, front + 0.06)
  group.add(spill)
  // What keeps the desk on the floor.
  const shade = new T.Mesh(
    new T.PlaneGeometry(W + 0.5, D + 0.5),
    new T.MeshBasicMaterial({ map: pool('#0007'), transparent: true, depthWrite: false }),
  )
  shade.rotation.x = -Math.PI / 2
  shade.position.y = 0.004
  group.add(shade)

  // Fluting: round walnut reeds side by side, either side of a lacquered panel.
  const panel = 0.74,
    low = toe + 0.02,
    high = H - slab - 0.13,
    pitch = 0.034
  const places: number[] = []
  for (let x = -inner / 2 + pitch / 2; x < inner / 2; x += pitch)
    if (Math.abs(x) > panel / 2 + pitch / 2) places.push(x)
  const reeds = new T.InstancedMesh(
    new T.CylinderGeometry(pitch / 2, pitch / 2, high - low, 12),
    new T.MeshStandardMaterial({ roughness: 0.38, envMapIntensity: 0.6, ...shiny }),
    places.length,
  )
  const random = dice(7)
  const grain = new T.Color()
  places.forEach((x, i) => {
    reeds.setMatrixAt(i, new T.Matrix4().setPosition(x, (low + high) / 2, front - 0.02))
    // No two boards off the same tree are quite one colour.
    reeds.setColorAt(i, grain.setHSL(0.065, 0.5, 0.15 + random() * 0.05, T.SRGBColorSpace))
  })
  reeds.castShadow = reeds.receiveShadow = true
  group.add(reeds)
  box(inner, 0.014, 0.02, brass, 0, high + 0.007, front - 0.012)
  box(inner, 0.014, 0.02, brass, 0, low - 0.007, front - 0.012)
  box(panel, high - low, 0.03, lacquer, 0, (low + high) / 2, front - 0.018)
  for (const side of [-1, 1])
    box(0.012, high - low, 0.034, brass, (side * panel) / 2, (low + high) / 2, front - 0.016)
  const words = new T.Mesh(
    new T.PlaneGeometry(0.46, 0.1725),
    new T.MeshBasicMaterial({ map: plaque(), transparent: true, depthWrite: false }),
  )
  words.position.set(0, low + 0.1, front - 0.002)
  group.add(words)
  // The house badge, set in a brass ring above the words.
  // Imported only now: the bake script loads this file outside the bundler, where a picture is no module.
  const emblem = new T.Texture()
  void import('./badge.png').then(({ default: url }) =>
    new T.ImageLoader().load(url, (image) => {
      emblem.image = image
      emblem.needsUpdate = true
      changed?.()
    }),
  )
  emblem.colorSpace = T.SRGBColorSpace
  emblem.anisotropy = 8
  const round = 0.25
  const seal = new T.Mesh(
    new T.CircleGeometry(round, 64),
    new T.MeshBasicMaterial({ map: emblem, transparent: true }),
  )
  seal.position.set(0, high - 0.06 - round, front - 0.001)
  group.add(seal)
  const rim = add(
    new T.TorusGeometry(round + 0.006, 0.006, 12, 96),
    brass,
    0,
    high - 0.06 - round,
    front - 0.003,
  )
  rim.castShadow = false

  // The side the guide works from: a lower top for her papers.
  box(inner, 0.03, D - 0.2, walnut, 0, H - 0.32, -0.07)

  // A banker's lamp: brass foot and stem, green glass shade, and the light it throws on the stone.
  const lamp = -W / 2 + 0.34
  post(0.065, 0.014, brass, lamp, H + 0.007, 0)
  post(0.009, 0.24, brass, lamp, H + 0.13, -0.02)
  const hood = add(
    new T.CylinderGeometry(0.05, 0.05, 0.24, 24, 1, false, 0, Math.PI),
    emerald,
    lamp,
    H + 0.25,
    0.01,
  )
  hood.rotation.z = Math.PI / 2
  hood.rotation.y = Math.PI / 2
  ;(hood.material as T.Material).side = T.DoubleSide
  box(0.2, 0.006, 0.05, warm, lamp, H + 0.252, 0.01).castShadow = false
  const glow = new T.Mesh(
    new T.PlaneGeometry(0.62, 0.46),
    new T.MeshBasicMaterial({
      map: pool('#ffd9a070'),
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      toneMapped: false,
    }),
  )
  glow.rotation.x = -Math.PI / 2
  glow.position.set(lamp, H + 0.002, 0.02)
  group.add(glow)

  // A bell to ring for service, and the guest book.
  const bell = W / 2 - 0.36
  post(0.055, 0.008, lacquer, bell, H + 0.004, 0.1)
  add(new T.SphereGeometry(0.045, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), brass, bell, H + 0.008, 0.1)
  post(0.007, 0.02, brass, bell, H + 0.06, 0.1)
  const book = box(0.3, 0.016, 0.21, leather, 0.1, H + 0.008, -0.03)
  book.rotation.y = 0.12
  box(0.3, 0.004, 0.012, brass, 0.1, H + 0.018, -0.03).rotation.y = 0.12

  return group
}
