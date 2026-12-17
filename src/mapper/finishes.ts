import * as T from 'three'
import { columns, depth, topWidth, type Segment } from './room'
import type { Fixture } from './furniture'
import type { Bake } from './lightmap'

const size = 512
type Finish = 'floor' | 'carpet' | 'paint' | 'wallpaper' | 'tile' | 'ceiling'
const cache = new Map<Finish, Uint8Array>()
const flecks = [
  [226, 150, 132],
  [128, 170, 214],
  [232, 196, 110],
  [134, 190, 160],
]

// Periodic noise keeps the grain continuous across the edges of each repeat.
function grain(cols: number, rows: number, random: () => number) {
  const values = Float32Array.from({ length: cols * rows }, random)
  return (u: number, v: number) => {
    const x = u * cols,
      y = v * rows,
      i = Math.floor(x),
      j = Math.floor(y)
    const a = j * cols,
      b = ((j + 1) % rows) * cols,
      k = (i + 1) % cols
    const s = x - i,
      t = y - j
    return (
      (values[a + i] * (1 - s) + values[a + k] * s) * (1 - t) +
      (values[b + i] * (1 - s) + values[b + k] * s) * t
    )
  }
}

function pixels(kind: Finish) {
  const cached = cache.get(kind)
  if (cached) return cached
  let seed = 301
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) | 0) / 2147483648
  const cloud = grain(9, 9, random),
    fine = grain(54, 54, random),
    fibres = grain(230, 17, random)
  const tones = Float32Array.from({ length: 52 }, random)
  const floor = kind === 'floor',
    carpet = kind === 'carpet',
    tile = kind === 'tile',
    overhead = kind === 'ceiling',
    paper = kind === 'wallpaper'
  // Wall tiles are 0.6 m by 0.2 m; floor and ceiling boards are 0.6 m square.
  const rows = tile ? 13 : 4
  const bytes = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size,
        v = (y + 0.5) / size
      let value =
        (floor ? 156 : carpet ? 52 : overhead ? 240 : tile ? 233 : 240) +
        random() * (floor ? 9 : carpet ? 16 : 5) +
        cloud(u, v) * (floor ? 7 : 2) +
        fine(u, v) * 3
      if (floor) value += fibres(u, v) * 6
      if (floor || tile || overhead) {
        const col = u * 4,
          row = v * rows
        const gap = Math.min(
          Math.abs(col - Math.round(col)) * 128,
          (Math.abs(row - Math.round(row)) * size) / rows,
        )
        value += tones[Math.floor(row) * 4 + Math.floor(col)] * (floor ? 5 : 3)
        if (gap < 1) value -= overhead ? 16 : floor ? 21 : 31
        else if (gap < 2) value += 4
      }
      // Walls darken where they meet the floor and the ceiling.
      if (!floor && !carpet && !overhead) value -= 35 * Math.exp(-v * 21) + 38 * Math.exp((v - 1) * 10)
      if (overhead && random() > 0.93) value -= 29
      // Room colours come from the material, so the walls stay neutral here.
      const warm = floor ? 4 : 0,
        cool = floor ? 3 : carpet ? -3 : 0
      const i = (y * size + x) * 4
      bytes[i] = Math.min(255, value + warm)
      bytes[i + 1] = Math.min(255, value)
      bytes[i + 2] = Math.min(255, value - cool)
      bytes[i + 3] = 255
      // The wallpaper has sparse confetti flecks. The generator spans -1 to 1.
      if (paper && random() > 0.996) bytes.set(flecks[Math.floor(Math.abs(random()) * flecks.length)], i)
    }
  cache.set(kind, bytes)
  return bytes
}

// How matt each finish is by day, when the room is mirrored in it: the floor tiles and the
// glazed wall tiles show the windows and the lamps, paint and ceiling board only a sheen.
const matt: Record<Finish, number> = {
  floor: 0.2,
  tile: 0.3,
  paint: 0.86,
  wallpaper: 0.9,
  ceiling: 0.95,
  carpet: 1,
}

export function finish(kind: Finish, tint = 0xffffff, light?: Bake) {
  const map = new T.DataTexture(pixels(kind), size, size)
  map.colorSpace = T.SRGBColorSpace
  map.wrapS = T.RepeatWrapping
  if (kind === 'floor' || kind === 'carpet' || kind === 'ceiling') map.wrapT = T.RepeatWrapping
  map.generateMipmaps = true
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.anisotropy = 4
  map.needsUpdate = true
  // By day the bake leaves the sunlight out, and the surface takes it, and the room's reflection, live.
  if (light?.day)
    return new T.MeshStandardMaterial({
      map,
      color: tint,
      lightMap: light.map,
      lightMapIntensity: light.intensity,
      roughness: matt[kind],
      ...(kind === 'floor' || kind === 'tile' ? { bumpMap: map, bumpScale: 0.002 } : {}),
    })
  // Baked surfaces already hold their lighting, so the lamps are not evaluated on them.
  if (light)
    return new T.MeshBasicMaterial({
      map,
      color: tint,
      lightMap: light.map,
      lightMapIntensity: light.intensity,
    })
  // Only the floor has a sheen. Matt paint, tile and ceiling board skip the specular
  // term, which roughly halves the cost of every lamp on most of the screen.
  return kind === 'floor'
    ? new T.MeshStandardMaterial({ map, bumpMap: map, bumpScale: 0.003, roughness: 0.52 })
    : new T.MeshLambertMaterial({ map, bumpMap: map, bumpScale: 0.0015, color: tint })
}

// Frosted film on the interior glass: dense near the floor and clear above eye
// level, with the studio's lettering across the fade as in the room.
export function film() {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 1024
  const g = canvas.getContext('2d')!
  const fade = g.createLinearGradient(0, 0, 0, canvas.height)
  fade.addColorStop(0.27, 'rgb(226 238 235 / 0)')
  fade.addColorStop(0.45, 'rgb(226 238 235 / 0.38)')
  fade.addColorStop(0.66, 'rgb(226 238 235 / 0.84)')
  fade.addColorStop(1, 'rgb(226 238 235 / 0.9)')
  g.fillStyle = fade
  g.fillRect(0, 0, canvas.width, canvas.height)
  const label = "Let's Coding&Play 렛츠 코딩앤플레이"
  g.font = '700 40px Pretendard, "Malgun Gothic", "Apple SD Gothic Neo", sans-serif'
  g.font = g.font.replace('40px', (40 * canvas.width * 0.78) / g.measureText(label).width + 'px')
  g.textAlign = 'center'
  g.fillStyle = 'rgb(28 32 38 / 0.82)'
  g.fillText(label, canvas.width / 2, canvas.height * 0.51)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.wrapS = T.RepeatWrapping
  map.anisotropy = 4
  // Unlit: the film covers much of the view from the lobby, and it is evenly lit anyway.
  return new T.MeshBasicMaterial({ map, color: 0xdcdfde, transparent: true, depthWrite: false })
}

// Bake contact shading at room rebuild time, so walking needs no shadow pass.
export function floorShade(walls: Segment[], items: Fixture[]) {
  const canvas = document.createElement('canvas')
  const scale = 40
  canvas.width = Math.round(topWidth * scale)
  canvas.height = Math.round(depth * scale)
  const g = canvas.getContext('2d')!
  g.fillStyle = 'white'
  g.fillRect(0, 0, canvas.width, canvas.height)
  g.scale(scale, scale)
  function shade(x: number, y: number, w: number, d: number, angle: number, alpha: number) {
    g.save()
    g.translate(x, y)
    g.rotate(angle)
    g.fillStyle = 'black'
    g.globalAlpha = alpha
    g.fillRect(-w / 2, -d / 2, w, d)
    g.restore()
  }
  for (const { x, y, x2, y2 } of walls)
    shade((x + x2) / 2, (y + y2) / 2, Math.hypot(x2 - x, y2 - y), 0.26, Math.atan2(y2 - y, x2 - x), 0.83)
  for (const { x, y } of columns) shade(x, y, 0.86, 0.86, 0, 0.85)
  for (const f of items)
    if (f.z < 0.2)
      shade(
        f.x,
        f.y,
        f.width + 0.12,
        f.depth + 0.12,
        (f.angle * Math.PI) / 180,
        f.kind === 'chair' ? 0.56 : 0.72,
      )
  const blurred = canvas.cloneNode() as HTMLCanvasElement
  const ctx = blurred.getContext('2d')!
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, blurred.width, blurred.height)
  ctx.filter = 'blur(4px)'
  ctx.drawImage(canvas, 0, 0)
  const texture = new T.CanvasTexture(blurred)
  texture.channel = 1
  return texture
}

// Extruded floor UVs already use metres. Use a second set for the full-room shadow.
export function floorUV(geometry: T.ExtrudeGeometry | T.ShapeGeometry) {
  const uv = geometry.getAttribute('uv')
  const shade = uv.clone()
  for (let i = 0; i < uv.count; i++) {
    const x = uv.getX(i),
      y = uv.getY(i)
    shade.setXY(i, x / topWidth, 1 + y / depth)
    uv.setXY(i, x / 2.4, y / 2.4)
  }
  geometry.setAttribute('uv1', shade)
}

export function wallUV(geometry: T.BoxGeometry) {
  const { width, depth } = geometry.parameters
  const uv = geometry.getAttribute('uv'),
    normal = geometry.getAttribute('normal')
  for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) * (normal.getX(i) ? depth : width)) / 2.4)
}

// Repeat the film once per pane, so the lettering sits between the mullions on both faces.
export function paneUV(geometry: T.BoxGeometry, panes: number) {
  const { width } = geometry.parameters
  const uv = geometry.getAttribute('uv'),
    pos = geometry.getAttribute('position'),
    normal = geometry.getAttribute('normal')
  for (let i = 0; i < uv.count; i++)
    uv.setX(i, ((pos.getX(i) * (normal.getZ(i) || 1)) / width) * panes + (panes % 2 ? 0.5 : 0))
}
