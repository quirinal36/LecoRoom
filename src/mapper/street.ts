import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { afternoon, sunward } from './lightmap'

// The street of outside.ts in daylight, for the look of daylight.ts. There every face is painted with
// its own light; here the sky lights it and its glass mirrors the sky, the sun when there is one
// throws shadows, and the distance fades into the haze.
// Plan x runs east and z south, as indoors; the room's floor is the third storey.
// Its measures are read off the photographs taken from the east window of room 2.
const ground = -8.6
const road = { from: 18.5, to: 46.7 }
const arcade = 68
const height = 26.5
// The arcade's wings along the street, and the way in between them.
const wings = { north: -62, gate: [0.6, 9.6], south: 48.7 }
// Our own building, which the room is the south-east corner of: how far it runs along the street
// and how high.
const home = { north: -30, south: 9.5, top: 12, front: 13 }
// The building next door to the south, a few metres past room 2's south window: clad in pale stone,
// taller than ours, and set back from the street so that the photographs out of the east window
// do not show it. Nothing of the sky is seen past it from the room.
export const neighbour = { west: -16, east: 11.5, north: 12.4, south: 40, bottom: ground, top: ground + 21 }
const sunny = afternoon.sun > 0
// Where those photographs were taken from, and what scripts/street-photo.py made of them: one picture,
// spanning these bearings clockwise from north and this far below and above the horizon, in degrees.
const eye = new T.Vector3(12.4, 1.5, 6.8)
// The lamp post below the window stands on the kerb: so thick against the posts across the road
// that it can be no further out.
const kerb = road.from - 0.7
type Span = { bearing: number[]; rise: number[] }
// `sky` holds the colours of the photographed sky, low over the roofs and high up, as sRGB. `post` is
// that lamp post cut out on its own, and `axis` the bearing of the pole's middle.
export type Outlook = Span & { url: string; sky?: number[][]; post?: Span & { url: string; axis: number } }

type Pen = CanvasRenderingContext2D
function canvas(width: number, tall: number) {
  const made = document.createElement('canvas')
  made.width = width
  made.height = tall
  return made.getContext('2d')!
}
function texture(pen: Pen, colour = true) {
  const made = new T.CanvasTexture(pen.canvas)
  made.colorSpace = colour ? T.SRGBColorSpace : T.NoColorSpace
  made.wrapS = made.wrapT = T.RepeatWrapping
  made.anisotropy = 8
  return made
}
// The same numbers on every visit.
function dice(seed: number) {
  return () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296
}
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const ease = (from: number, to: number, v: number) => T.MathUtils.smoothstep(v, from, to)

// Soft noise for clouds and tree crowns: a lattice of random values, summed over four scales.
function cloud(x: number, y: number, z = 0) {
  let sum = 0,
    size = 0.5
  for (let octave = 0; octave < 4; octave++, size /= 2, x *= 2.03, y *= 2.03, z *= 2.03) {
    const i = Math.floor(x),
      j = Math.floor(y),
      k = Math.floor(z)
    const s = ease(0, 1, x - i),
      t = ease(0, 1, y - j),
      u = ease(0, 1, z - k)
    const at = (a: number, b: number, c: number) => {
      const n = Math.sin(a * 127.1 + b * 311.7 + c * 74.7 + octave * 19.19) * 43758.5453
      return n - Math.floor(n)
    }
    const plane = (c: number) =>
      mix(mix(at(i, j, c), at(i + 1, j, c), s), mix(at(i, j + 1, c), at(i + 1, j + 1, c), s), t)
    sum += size * mix(plane(k), plane(k + 1), u)
  }
  return sum / 0.9375
}

// The whole sky as one picture, wrapped round the horizon: deeper overhead and pale where it meets the
// roofs, brighter towards a sun that is out, under broken cloud. Below the horizon it is the ground's
// glare. Given the colours of a photographed sky, its cloud takes them, so that the two meet unseen.
function heaven(colours?: number[][]) {
  const width = 1024,
    tall = 512
  const pen = canvas(width, tall)
  const picture = pen.createImageData(width, tall)
  const sun = sunward()
  for (let y = 0; y < tall; y++) {
    const rise = (0.5 - (y + 0.5) / tall) * Math.PI
    for (let x = 0; x < width; x++) {
      const turn = ((x + 0.5) / width - 0.5) * 2 * Math.PI
      const dx = Math.cos(turn) * Math.cos(rise),
        dy = Math.sin(rise),
        dz = Math.sin(turn) * Math.cos(rise)
      let tone = [0.56, 0.56, 0.55]
      if (dy >= 0) {
        const up = Math.pow(dy, 0.5)
        tone = [mix(0.84, 0.3, up), mix(0.88, 0.47, up), mix(0.93, 0.74, up)]
        const near = sunny ? Math.max(0, dx * sun.x + dy * sun.y + dz * sun.z) : 0
        const glow = 0.22 * near ** 6 + 0.5 * near ** 90
        // Clouds lie on a level sheet, so they crowd together towards the horizon.
        const reach = 1.1 / (dy + 0.1)
        const puff = cloud(dx * reach + 3.7, dz * reach + 1.3)
        // The thick of a cloud is grey underneath.
        const thick = ease(0.6, 0.8, puff)
        if (colours) {
          const cover = ease(0.3, 0.48, puff) * ease(0.0, 0.08, dy) * 0.97 + ease(0.08, 0, dy) * 0.97
          const deck = colours[0].map(
            (v, c) => mix(v, colours[1][c], ease(0, 0.5, dy)) * mix(1.04, 0.9, thick),
          )
          tone = tone.map((v, c) => mix(v, deck[c], cover))
        } else {
          const cover = ease(0.4, 0.6, puff) * ease(0.015, 0.12, dy) * 0.94
          const body = mix(0.98, 0.84, thick)
          tone = tone.map((v, c) => mix(Math.min(1, v + glow), body + (c - 1) * -0.012, cover))
        }
      } else tone = tone.map((v, c) => mix([0.8, 0.84, 0.88][c], v, ease(0, 0.12, -dy)))
      picture.data.set([tone[0] * 255, tone[1] * 255, tone[2] * 255, 255], (y * width + x) * 4)
    }
  }
  pen.putImageData(picture, 0, 0)
  const sky = texture(pen)
  sky.mapping = T.EquirectangularReflectionMapping
  return sky
}

// A facade is drawn twice at once: its colours, and where it is matt wall or glass that mirrors the sky.
const matt = 'rgb(0,226,0)',
  pane = 'rgb(0,20,210)',
  blind = 'rgb(0,170,30)'
type Ink = { pen: Pen; mask: Pen; random: () => number }
function leaf(width: number, tall: number, seed: number, draw: (ink: Ink) => void) {
  const pen = canvas(width, tall),
    mask = canvas(width / 2, tall / 2)
  mask.scale(0.5, 0.5)
  mask.fillStyle = matt
  mask.fillRect(0, 0, width, tall)
  const random = dice(seed)
  draw({ pen, mask, random })
  // Weather: rain has run down the wall, and no two panels have aged alike.
  for (let i = 0; i < (width * tall) / 2600; i++) {
    const x = random() * width,
      y = random() * tall
    pen.fillStyle = random() < 0.6 ? 'rgba(60,52,40,0.05)' : 'rgba(255,255,255,0.05)'
    pen.fillRect(x, y, 2 + random() * 5, 10 + random() * tall * 0.12)
  }
  return { map: texture(pen), gloss: texture(mask, false) }
}
// A window: dark glass set back in the wall, its lintel and the jamb on the sun's side in shadow.
// Behind some panes a blind is down.
function glaze({ pen, mask, random }: Ink, x: number, y: number, w: number, h: number, tint = '#5b6f7b') {
  const shade = pen.createLinearGradient(0, y, 0, y + h)
  shade.addColorStop(0, tint)
  shade.addColorStop(1, '#27333b')
  pen.fillStyle = shade
  pen.fillRect(x, y, w, h)
  mask.fillStyle = pane
  mask.fillRect(x, y, w, h)
  if (random() < 0.22) {
    const drop = h * (0.25 + random() * 0.7)
    pen.fillStyle = random() < 0.7 ? '#c9c5ba' : '#8d8a82'
    pen.fillRect(x, y, w, drop)
    mask.fillStyle = blind
    mask.fillRect(x, y, w, drop)
  }
  pen.fillStyle = 'rgba(0,0,0,0.42)'
  pen.fillRect(x, y, w, Math.max(2, h * 0.035))
  pen.fillRect(x + w - Math.max(2, w * 0.05), y, Math.max(2, w * 0.05), h)
}
// A shop sign: a board with a line or two of lettering too far away to read.
function sign({ pen, random }: Ink, x: number, y: number, w: number, h: number) {
  const boards = ['#e9e5da', '#2b3036', '#b5372d', '#27456b', '#d9a93a', '#3d6b52', '#f1efe9', '#5a5148']
  const board = boards[Math.floor(random() * boards.length)]
  pen.fillStyle = board
  pen.fillRect(x, y, w, h)
  pen.fillStyle = board === '#e9e5da' || board === '#f1efe9' || board === '#d9a93a' ? '#2c3138' : '#f3f1ea'
  let at = x + w * 0.1
  while (at < x + w * 0.88) {
    const wide = h * (0.25 + random() * 0.4)
    pen.fillRect(at, y + h * 0.28, wide, h * 0.46)
    at += wide + h * (0.1 + random() * 0.25)
  }
  pen.fillStyle = 'rgba(0,0,0,0.3)'
  pen.fillRect(x, y + h, w, 3)
}
// Stone cladding: a coat of cream, the joints between its panels, and a coping along the top.
function clad({ pen }: Ink, width: number, tall: number, base: string, across = 96, down = 48) {
  pen.fillStyle = base
  pen.fillRect(0, 0, width, tall)
  pen.fillStyle = 'rgba(70,60,45,0.16)'
  for (let x = 0; x < width; x += across) pen.fillRect(x, 0, 1.5, tall)
  for (let y = 0; y < tall; y += down) pen.fillRect(0, y, width, 1.5)
  pen.fillStyle = '#d9d1bf'
  pen.fillRect(0, 0, width, 44)
  pen.fillStyle = 'rgba(0,0,0,0.3)'
  pen.fillRect(0, 44, width, 7)
}
// The ground floor: a dark granite base, shop windows under their signs, and the shade of the canopy.
function shops(ink: Ink, width: number, tall: number, from: number, bay: number) {
  const { pen } = ink
  pen.fillStyle = '#57514b'
  pen.fillRect(0, from, width, tall - from)
  pen.fillStyle = 'rgba(0,0,0,0.38)'
  pen.fillRect(0, from, width, 26)
  for (let x = bay * 0.12; x < width - bay * 0.5; x += bay) {
    glaze(ink, x, from + 96, bay * 0.8, tall - from - 96, '#3a474e')
    sign(ink, x, from + 44, bay * 0.8, 42)
  }
}

// The north wing: tall slits of glass between cream pilasters, storey after storey.
const pilasters = () =>
  leaf(2048, 1024, 11, (ink) => {
    const { pen } = ink
    clad(ink, 2048, 1024, '#cbc1ab')
    for (let x = 80; x < 1800; x += 124) {
      for (let floor = 0; floor < 4; floor++) glaze(ink, x, 140 + floor * 146, 44, 122)
      // The spandrels between the storeys are opaque.
      pen.fillStyle = '#39434a'
      for (let floor = 1; floor < 4; floor++) pen.fillRect(x, 116 + floor * 146, 44, 24)
    }
    shops(ink, 2048, 1024, 744, 300)
    // The name runs down the corner by the arcade.
    pen.save()
    pen.translate(1936, 200)
    pen.rotate(Math.PI / 2)
    pen.fillStyle = '#3a4047'
    pen.font = "700 84px Georgia, 'Times New Roman', serif"
    pen.fillText('M-STREET', 0, 30)
    pen.restore()
  })
// The south wing: bays of glass with a band of shop signs across them.
const bays = () =>
  leaf(2048, 1024, 23, (ink) => {
    clad(ink, 2048, 1024, '#cec4ae')
    for (let x = 52; x < 2000; x += 200) {
      for (const [y, h] of [
        [124, 240],
        [428, 280],
      ])
        for (const column of [0, 1])
          for (const row of [0, 1]) glaze(ink, x + column * 80, y + (row * h) / 2, 74, h / 2 - 6, '#587880')
      sign(ink, x - 8, 372, 172, 46)
    }
    shops(ink, 2048, 1024, 744, 264)
  })
// The recess between the wings: the arched window over the way in.
const gate = () =>
  leaf(512, 1024, 37, (ink) => {
    const { pen, mask } = ink
    clad(ink, 512, 1024, '#c8bea8', 128, 64)
    for (const sheet of [pen, mask]) {
      sheet.fillStyle = sheet === pen ? '#4f6b74' : pane
      sheet.beginPath()
      sheet.moveTo(80, 660)
      sheet.lineTo(80, 380)
      sheet.arc(256, 380, 176, Math.PI, 0)
      sheet.lineTo(432, 660)
      sheet.fill()
    }
    pen.strokeStyle = '#d9d3c4'
    pen.lineWidth = 7
    for (let i = 1; i < 6; i++) {
      const angle = Math.PI + (i * Math.PI) / 6
      pen.beginPath()
      pen.moveTo(256, 380)
      pen.lineTo(256 + Math.cos(angle) * 176, 380 + Math.sin(angle) * 176)
      pen.stroke()
    }
    for (const y of [380, 520]) pen.strokeRect(80, y, 352, 0.01)
    for (const x of [168, 256, 344]) pen.strokeRect(x, 380, 0.01, 280)
    pen.fillStyle = '#e6e0d1'
    pen.fillRect(40, 676, 432, 72)
    pen.fillStyle = '#3b4148'
    pen.font = "700 48px Georgia, 'Times New Roman', serif"
    pen.textAlign = 'center'
    pen.fillText('M-STREET', 256, 730)
    glaze(ink, 80, 772, 352, 252, '#2f3a40')
  })
// Four storeys by four bays of a tower, repeated up and across it.
const storeys = (seed: number, wall: string, tint: string) =>
  leaf(512, 512, seed, (ink) => {
    ink.pen.fillStyle = wall
    ink.pen.fillRect(0, 0, 512, 512)
    for (let row = 0; row < 4; row++)
      for (let column = 0; column < 4; column++) {
        glaze(ink, column * 128 + 14, row * 128 + 30, 48, 70, tint)
        glaze(ink, column * 128 + 66, row * 128 + 30, 48, 70, tint)
        ink.pen.fillStyle = 'rgba(0,0,0,0.16)'
        ink.pen.fillRect(column * 128, row * 128 + 116, 128, 4)
      }
  })
// Pale stone cladding in large slabs, no two quite alike, with a window here and there: eight metres
// of it square.
const stone = () =>
  leaf(1024, 1024, 61, (ink) => {
    const { pen, random } = ink
    const across = 1024 / 7,
      down = 1024 / 14
    for (let y = 0; y < 14; y++)
      for (let x = 0; x < 7; x++) {
        const tone = (random() - 0.5) * 14
        pen.fillStyle = `rgb(${205 + tone},${192 + tone},${181 + tone})`
        pen.fillRect(x * across, y * down, across, down)
      }
    pen.fillStyle = 'rgba(90,75,62,0.35)'
    for (let x = 0; x <= 7; x++) pen.fillRect(x * across - 1, 0, 2, 1024)
    for (let y = 0; y <= 14; y++) pen.fillRect(0, y * down - 1, 1024, 2)
    // One storey is three and a half metres; a narrow window sits in every other bay of two of them.
    for (const y of [0.18, 0.62])
      for (const x of [1, 5]) glaze(ink, x * across + 10, y * 1024, across - 20, 150, '#4d5a62')
  })
// Ten lanes of asphalt, worn paler where the wheels run, with a dash of every lane line.
const asphalt = () => {
  const pen = canvas(1024, 512),
    random = dice(5)
  pen.fillStyle = '#4a4c50'
  pen.fillRect(0, 0, 1024, 512)
  for (let i = 0; i < 9000; i++) {
    pen.fillStyle = random() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.07)'
    pen.fillRect(random() * 1024, random() * 512, 1 + random() * 3, 2 + random() * 26)
  }
  for (let lane = 0; lane < 10; lane++)
    for (const wheel of [0.3, 0.7]) {
      pen.fillStyle = 'rgba(150,150,150,0.07)'
      pen.fillRect(((lane + wheel) * 1024) / 10 - 12, 0, 24, 512)
    }
  for (let lane = 1; lane < 10; lane++) {
    const x = (lane * 1024) / 10
    pen.fillStyle = lane === 5 ? '#c9a742' : '#d9dad6'
    if (lane === 5) (pen.fillRect(x - 9, 0, 5, 512), pen.fillRect(x + 4, 0, 5, 512))
    else pen.fillRect(x - 3, 0, 6, 290)
  }
  return texture(pen)
}
// Paving slabs, none of them quite the colour of the next.
const paving = (seed: number, base: number) => {
  const pen = canvas(256, 256),
    random = dice(seed)
  for (let y = 0; y < 8; y++)
    for (let x = 0; x < 8; x++) {
      const tone = base + (random() - 0.5) * 16
      pen.fillStyle = `rgb(${tone},${tone - 2},${tone - 7})`
      pen.fillRect(x * 32, y * 32, 32, 32)
    }
  pen.fillStyle = 'rgba(60,55,48,0.3)'
  for (let i = 0; i < 8; i++) (pen.fillRect(i * 32, 0, 1, 256), pen.fillRect(0, i * 32, 256, 1))
  return texture(pen)
}
// Leaves in the light and in each other's shade.
const foliage = () => {
  const pen = canvas(256, 128),
    random = dice(9)
  pen.fillStyle = '#8c9a7c'
  pen.fillRect(0, 0, 256, 128)
  for (let i = 0; i < 5200; i++) {
    const tone = random()
    pen.fillStyle =
      tone < 0.5 ? 'rgba(30,44,22,0.34)' : tone < 0.85 ? 'rgba(170,186,132,0.3)' : 'rgba(222,230,180,0.3)'
    pen.beginPath()
    pen.arc(random() * 256, random() * 128, 0.6 + random() * 1.8, 0, Math.PI * 2)
    pen.fill()
  }
  const leaves = texture(pen)
  leaves.repeat.set(3, 2)
  return leaves
}

// With an `outlook` the street is seen as it was photographed, and modelled only where no photograph reaches.
export function buildStreet(outlook?: Outlook) {
  const group = new T.Group()
  // The distance takes on the colour of the horizon. `sky`, `gain` and `photo` set how bright the
  // sky, the street and the street's photograph are against the room.
  const air = {
    haze: { value: new T.Vector4(0.625, 0.717, 0.825, 0.0011) },
    sky: { value: 1 },
    gain: { value: 1 },
    photo: { value: 1 },
  }
  // Under a photographed sky the distance takes its colour low over the roofs.
  if (outlook?.sky) {
    const low = new T.Color().setRGB(...(outlook.sky[0] as [number, number, number]), T.SRGBColorSpace)
    air.haze.value.set(low.r, low.g, low.b, air.haze.value.w)
  }
  function daylit<M extends T.MeshStandardMaterial>(material: M) {
    material.customProgramCacheKey = () => 'street'
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, air)
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nuniform vec4 haze;\nuniform float sky;\nuniform float gain;',
        )
        .replace(
          '#include <opaque_fragment>',
          'outgoingLight = mix( outgoingLight * gain, haze.rgb * sky, 1.0 - exp( - length( vViewPosition ) * haze.a ) );\n#include <opaque_fragment>',
        )
    }
    return material
  }
  const flat = (color: number, roughness = 0.92) => daylit(new T.MeshStandardMaterial({ color, roughness }))
  const skin = (map: T.Texture, roughness = 0.92) => daylit(new T.MeshStandardMaterial({ map, roughness }))
  // One drawing serves faces of any size: each takes its own copy to repeat as often as it needs.
  const face = (drawn: ReturnType<typeof leaf>, columns = 1, rows = 1) => {
    const [map, gloss] = [drawn.map, drawn.gloss].map((sheet) => {
      const copy = sheet.clone()
      copy.repeat.set(columns, rows)
      copy.needsUpdate = true
      return copy
    })
    return daylit(
      new T.MeshStandardMaterial({
        map,
        roughnessMap: gloss,
        metalnessMap: gloss,
        roughness: 1,
        metalness: 1,
      }),
    )
  }
  // +x, -x, +y, -y, +z, -z.
  function block(
    x: number,
    z: number,
    width: number,
    length: number,
    tall: number,
    faces: T.Material | T.Material[],
    base = ground,
  ) {
    const mesh = new T.Mesh(new T.BoxGeometry(width, tall, length), faces)
    mesh.position.set(x + width / 2, base + tall / 2, z + length / 2)
    group.add(mesh)
    return mesh
  }
  const floor = (x: number, z: number, width: number, length: number, material: T.Material, lift = 0) => {
    const mesh = new T.Mesh(new T.PlaneGeometry(width, length), material)
    mesh.rotation.x = -Math.PI / 2
    mesh.position.set(x + width / 2, ground + lift, z + length / 2)
    group.add(mesh)
    return mesh
  }

  // The street: pavement, ten lanes, and the plaza in front of the arcade.
  floor(-400, -400, 900, 900, flat(0x8f918d))
  const lanes = asphalt()
  lanes.repeat.set(1, 60)
  floor(road.from, -240, road.to - road.from, 480, skin(lanes), 0.02)
  const plaza = paving(3, 170)
  plaza.repeat.set((arcade - road.to) / 3.2, 150)
  floor(road.to, -240, arcade - road.to, 480, skin(plaza), 0.03)
  const pavement = paving(4, 150)
  pavement.repeat.set(2, 150)
  floor(12, -240, road.from - 12, 480, skin(pavement), 0.03)
  // The crossing at the junction to the south.
  const stripes = canvas(256, 64)
  stripes.fillStyle = '#4a4c50'
  stripes.fillRect(0, 0, 256, 64)
  stripes.fillStyle = '#dcddd9'
  for (let x = 6; x < 256; x += 22) stripes.fillRect(x, 4, 12, 56)
  floor(road.from, 59, road.to - road.from, 5, skin(texture(stripes)), 0.04)

  // The arcade across the road and the towers standing on it.
  const cream = flat(0xc6bca6),
    roof = flat(0x9a9890)
  const [open, shut] = wings.gate
  const spans = [
    [wings.north, open - wings.north],
    [shut, wings.south - shut],
  ]
  block(arcade, wings.north, 34, spans[0][1], height, [cream, face(pilasters()), roof, roof, cream, cream])
  block(arcade, shut, 34, spans[1][1], height, [cream, face(bays()), roof, roof, cream, cream])
  block(arcade + 6, open, 28, shut - open, height - 4.5, [cream, face(gate()), roof, roof, cream, cream])
  // What stands out from each wing catches the sun: a canopy over the shops, a cornice, and the parapet
  // of the roof garden. Plant rooms break the line of the roof.
  const canopy = flat(0x6f6a63, 0.7)
  for (const [z, length] of spans) {
    block(arcade - 2, z, 2, length, 0.3, canopy, ground + 5.2)
    block(arcade - 0.55, z, 0.55, length, 0.5, cream, ground + height - 0.55)
    block(arcade - 0.2, z, 0.5, length, 1.1, cream, ground + height)
  }
  for (const [x, z, w, l, tall] of [
    [3, -24, 5, 7, 2.6],
    [4, 20, 6, 5, 3],
    [2.5, 38, 4, 4, 2.2],
  ])
    block(arcade + x, z, w, l, tall, flat(0xaeaaa0, 0.8), ground + height)
  // The first is dark glass on the face we see, the second pale; a third stands further back.
  const dark = storeys(41, '#bfc1bf', '#3d525f'),
    pale = storeys(43, '#d3d2cc', '#6d8696'),
    grey = storeys(47, '#b9bbb8', '#5b7180')
  const tower = (x: number, z: number, width: number, length: number, tall: number, front: typeof dark) => {
    const main = face(front, width / 13.6, tall / 12),
      side = face(grey, length / 13.6, tall / 12)
    block(x, z, width, length, tall, [side, main, roof, roof, side, side], ground + height)
  }
  tower(arcade + 22, -41.9, 30, 44.5, 120, dark)
  tower(arcade + 22, 5.7, 30, 42, 130, pale)
  tower(arcade + 30, -95, 26, 34, 110, pale)

  // Next door, and housing blocks far off in the haze.
  {
    const { west, east, north, south, bottom, top } = neighbour
    const front = face(stone(), (east - west) / 8, (top - bottom) / 8),
      side = face(stone(), (south - north) / 8, (top - bottom) / 8)
    const next = block(west, north, east - west, south - north, top - bottom, [
      side,
      side,
      roof,
      roof,
      side,
      front,
    ])
    // The face towards us looks into the narrow gap between the two buildings, where little of the
    // sky reaches: darker the further down, and lighter towards the street, where the gap is open.
    next.geometry.dispose()
    next.geometry = new T.BoxGeometry(east - west, top - bottom, south - north, 8, 8, 1)
    const at = next.geometry.getAttribute('position')
    const light = new Float32Array(at.count * 3)
    for (let i = 0; i < at.count; i++) {
      const up = (at.getY(i) + (top - bottom) / 2) / (top - bottom),
        out = (at.getX(i) + (east - west) / 2) / (east - west)
      const facing = at.getZ(i) < 0
      const lit = facing ? mix(0.3, 1, up ** 1.2) * mix(0.75, 1, ease(0.6, 1, out)) : 1
      light.fill(lit, i * 3, i * 3 + 3)
    }
    next.geometry.setAttribute('color', new T.BufferAttribute(light, 3))
    for (const material of [front, side]) material.vertexColors = true
    // A sun that is out would be kept from room 2 by it.
    next.castShadow = sunny
    block(west, north - 0.25, east - west, 0.25, 0.8, flat(0xc2b6aa), top)
  }
  for (const [x, z, w, l, tall] of [
    [-60, 150, 40, 14, 26],
    [0, 190, 44, 14, 34],
    [58, 160, 40, 14, 30],
    [-130, 110, 40, 14, 24],
    [125, 170, 16, 40, 38],
    [150, -150, 18, 44, 90],
    [-90, -170, 44, 14, 60],
  ]) {
    const long = face(pale, Math.max(w, l) / 13.6, tall / 12),
      short = face(grey, Math.min(w, l) / 13.6, tall / 12)
    block(
      x,
      z,
      w,
      l,
      tall,
      w > l ? [short, short, roof, roof, long, long] : [long, long, roof, roof, short, short],
    )
  }

  // Shadows lie on the ground as dark patches, away from the sun: the sky still lights what is in them.
  // Under cloud there is only the darkening right underneath what stands there.
  const sun = sunward()
  const cast = sunny ? new T.Vector2(-sun.x, -sun.z).divideScalar(sun.y) : new T.Vector2()
  const shadow = new T.MeshBasicMaterial({
    color: 0x0b1626,
    transparent: true,
    opacity: sunny ? 0.56 : 0.3,
    depthWrite: false,
  })
  function shade(points: [number, number][], lift = 0.06) {
    const outline = new T.Shape(points.map(([x, z]) => new T.Vector2(x, -z)))
    const mesh = new T.Mesh(new T.ShapeGeometry(outline), shadow)
    mesh.rotation.x = -Math.PI / 2
    mesh.position.y = ground + lift
    group.add(mesh)
  }
  // Our own building's, across the pavement and the nearest lanes.
  const reach = cast.clone().multiplyScalar(home.top - ground)
  if (sunny)
    shade([
      [home.front, home.north],
      [home.front, home.south],
      [home.front + reach.x, home.south + reach.y],
      [home.front + reach.x, home.north + reach.y],
    ])

  // Trees, lamp posts and cars stand only in a street that is modelled throughout: beside a
  // photograph of the real ones they would look like toys.
  if (!outlook) furnish()
  function furnish() {
    // Street trees on both pavements, shrubs in the plaza, and trees on the arcade's roof garden.
    const spots: [number, number, number, number][] = []
    for (let z = -150; z <= 150; z += 9) {
      spots.push([16.2, z + 2, ground, 1])
      spots.push([road.to + 2.4, z, ground, 1.1])
      if (z % 2) spots.push([arcade - 3.5, z + 4, ground, 0.55])
    }
    for (const z of [-50, -41, -30, -19, 16, 28, 41]) spots.push([arcade + 5, z, ground + height, 0.8])
    // One crown, lumpy as a tree is, turned and stretched differently wherever it grows.
    // Its underside, where the leaves shade each other, is darker.
    const crown = mergeVertices(new T.IcosahedronGeometry(1, 3))
    const at = crown.getAttribute('position')
    const depths = new Float32Array(at.count * 3)
    for (let i = 0; i < at.count; i++) {
      const p = new T.Vector3().fromBufferAttribute(at, i)
      depths.fill(mix(0.34, 1, ease(-0.9, 0.5, p.y)), i * 3, i * 3 + 3)
      p.multiplyScalar(
        0.66 +
          0.56 * cloud(p.x * 1.5 + 5, p.y * 1.5 + 5, p.z * 1.5 + 5) +
          0.22 * cloud(p.x * 5 + 9, p.y * 5 + 9, p.z * 5 + 9),
      )
      at.setXYZ(i, p.x, p.y * 0.9, p.z)
    }
    crown.setAttribute('color', new T.BufferAttribute(depths, 3))
    crown.computeVertexNormals()
    const leaves = skin(foliage(), 0.85)
    leaves.vertexColors = true
    const crowns = new T.InstancedMesh(crown, leaves, spots.length * 4)
    const trunks = new T.InstancedMesh(new T.CylinderGeometry(0.12, 0.17, 1, 8), flat(0x4f4336), spots.length)
    const shades = new T.InstancedMesh(
      new T.CircleGeometry(1, 20).rotateX(-Math.PI / 2),
      shadow,
      spots.length,
    )
    const greens = [0x55703a, 0x637d42, 0x466234, 0x6f8848, 0x4f6a36]
    const place = new T.Object3D()
    const random = dice(77)
    spots.forEach(([x, z, base, size], i) => {
      const tall = 3.6 * size
      place.rotation.set(0, 0, 0)
      place.position.set(x, base + tall / 2, z)
      place.scale.set(size, tall, size)
      place.updateMatrix()
      trunks.setMatrixAt(i, place.matrix)
      // Four overlapping tufts make a crown that is not a ball.
      const green = greens[Math.floor(random() * greens.length)]
      for (const part of [0, 1, 2, 3]) {
        const wide = [2, 1.5, 1.4, 1.2][part] * size * (0.88 + random() * 0.26)
        place.position.set(
          x + [0, 0.9, -0.8, 0.1][part] * size,
          base + tall + [0.4, 1, 1.2, 2][part] * size,
          z + [0, -0.6, 0.5, 0.2][part] * size,
        )
        place.rotation.set(0, random() * 6.3, 0)
        place.scale.set(wide, wide * (0.8 + random() * 0.2), wide)
        place.updateMatrix()
        crowns.setMatrixAt(i * 4 + part, place.matrix)
        crowns.setColorAt(i * 4 + part, new T.Color(green).multiplyScalar(0.85 + random() * 0.3))
      }
      const high = tall + size
      place.position.set(x + cast.x * high, base + 0.07, z + cast.y * high)
      place.rotation.set(0, Math.atan2(cast.x, cast.y), 0)
      place.scale.set(2.3 * size, 1, 2.3 * size * Math.hypot(1, cast.length() * 0.5))
      place.updateMatrix()
      shades.setMatrixAt(i, place.matrix)
    })
    group.add(crowns, trunks, shades)

    // Lamp posts along both kerbs.
    const posts: [number, number][] = []
    for (let z = -144; z <= 150; z += 27) posts.push([road.from - 0.7, z], [road.to + 0.7, z + 13])
    const poles = new T.InstancedMesh(
      new T.CylinderGeometry(0.07, 0.1, 9, 8),
      flat(0x5b6066, 0.5),
      posts.length,
    )
    const heads = new T.InstancedMesh(new T.BoxGeometry(1.5, 0.12, 0.3), flat(0x5b6066, 0.5), posts.length)
    posts.forEach(([x, z], i) => {
      const lean = x < 30 ? 1 : -1
      poles.setMatrixAt(i, new T.Matrix4().makeTranslation(x, ground + 4.5, z))
      heads.setMatrixAt(i, new T.Matrix4().makeTranslation(x + lean * 0.7, ground + 9, z))
    })
    group.add(poles, heads)

    // A few cars, parked in time: lacquered bodies, dark glass, and the shade under each.
    const colours = [0xe9e9e6, 0x1d2024, 0xa9aeb4, 0x7c2622, 0x2b3f5c, 0xe9e9e6, 0x17191c, 0xc8cace, 0x3b4046]
    const lane = (road.to - road.from) / 10
    const cars = [
      [0, -34],
      [1, -9],
      [3, 12],
      [2, 44],
      [6, -22],
      [7, 3],
      [8, 26],
      [9, 61],
      [5, -58],
      [4, 78],
      [0, 17],
      [2, -52],
      [3, 68],
      [6, 40],
      [8, -44],
      [9, -6],
      [1, 58],
      [7, -70],
    ]
    const bodies = new T.InstancedMesh(
      new RoundedBoxGeometry(1.8, 0.66, 4.4, 2, 0.24),
      daylit(new T.MeshStandardMaterial({ roughness: 0.32, metalness: 0.3 })),
      cars.length,
    )
    const cabins = new T.InstancedMesh(
      new RoundedBoxGeometry(1.6, 0.56, 2.3, 2, 0.2),
      daylit(new T.MeshStandardMaterial({ color: 0x1a2227, roughness: 0.08, metalness: 0.75 })),
      cars.length,
    )
    const wheels = new T.InstancedMesh(
      new T.CylinderGeometry(0.33, 0.33, 0.24, 14).rotateZ(Math.PI / 2),
      flat(0x1b1c1e),
      cars.length * 4,
    )
    const under = new T.InstancedMesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), shadow, cars.length)
    cars.forEach(([n, z], i) => {
      const x = road.from + lane * n + lane / 2
      bodies.setMatrixAt(i, new T.Matrix4().makeTranslation(x, ground + 0.68, z))
      bodies.setColorAt(i, new T.Color(colours[i % colours.length]))
      cabins.setMatrixAt(i, new T.Matrix4().makeTranslation(x, ground + 1.22, z + (n < 5 ? 0.25 : -0.25)))
      ;[-1, 1].forEach((s, a) =>
        [-1, 1].forEach((t, b) =>
          wheels.setMatrixAt(
            i * 4 + a * 2 + b,
            new T.Matrix4().makeTranslation(x + s * 0.82, ground + 0.33, z + t * 1.4),
          ),
        ),
      )
      under.setMatrixAt(
        i,
        new T.Matrix4().compose(
          new T.Vector3(x + cast.x * 0.6, ground + 0.07, z + cast.y * 0.6),
          new T.Quaternion(),
          new T.Vector3(2 + cast.x * 1.2, 1, 4.6 - cast.y * 1.2),
        ),
      )
    })
    group.add(bodies, cabins, wheels, under)
  }

  // The photograph hangs where it was taken: on the ground as far as the arcade, and from there on
  // a wall along its front. Seen from the window it is the view itself, and from elsewhere in the
  // room the road and the fronts across it shift against the window frames as they should.
  const photos: T.Texture[] = []
  let closed = false
  let arrived: Promise<void> | undefined
  if (outlook) {
    const [west, east, low, high] = [...outlook.bearing, ...outlook.rise].map((v) => (v * Math.PI) / 180)
    const far = arcade - 2.2
    const picture = new T.ShaderMaterial({
      uniforms: {
        map: { value: null },
        eye: { value: eye },
        span: { value: new T.Vector4(west, east, low, high) },
        // Ten bays of the arcade's north wing; how far south the photograph's northern edge, faded
        // in, falls back for each metre out from the window; the tops of the fronts; and how far
        // out they stand.
        along: {
          value: new T.Vector4(30, 1 / Math.tan(west + (5 * Math.PI) / 180), ground + height + 1, far),
        },
        gain: air.photo,
        haze: air.haze,
        sky: air.sky,
      },
      vertexShader: /* glsl */ `
        varying vec3 vPlace;
        void main() {
          vPlace = ( modelMatrix * vec4( position, 1.0 ) ).xyz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D map;
        uniform vec3 eye;
        uniform vec4 span;
        uniform vec4 along;
        uniform float gain;
        uniform vec4 haze;
        uniform float sky;
        varying vec3 vPlace;
        // Where in the picture a point of the street was photographed. Bearings are counted from
        // the middle of the picture, so that they wrap round behind it.
        vec2 seen( vec3 point ) {
          vec3 away = normalize( point - eye );
          float middle = ( span.x + span.y ) / 2.0;
          float turn = atan( away.x * cos( middle ) + away.z * sin( middle ), away.x * sin( middle ) - away.z * cos( middle ) );
          return vec2( ( turn + middle - span.x ) / ( span.y - span.x ), ( asin( away.y ) - span.z ) / ( span.w - span.z ) );
        }
        vec4 shown( vec2 at ) {
          vec4 colour = texture2D( map, at );
          return at.x > 0.0 && at.x < 1.0 && at.y > 0.0 && at.y < 1.0 ? colour : vec4( 0.0 );
        }
        void main() {
          vec2 at = seen( vPlace );
          vec4 colour = shown( at );
          // The road and the fronts across it are much the same all along the street, so north of
          // where the photograph ends they are taken from as many bays further south as it takes,
          // seen through the haze of the extra distance. The towers above the fronts are not, and
          // are left to the sky.
          float edge = eye.z - ( vPlace.x - eye.x ) * along.y;
          float bays = max( 1.0, ceil( ( edge - vPlace.z ) / along.x ) );
          vec4 next = shown( seen( vPlace + vec3( 0.0, 0.0, bays * along.x ) ) );
          vec4 after = shown( seen( vPlace + vec3( 0.0, 0.0, ( bays + 1.0 ) * along.x ) ) );
          float moved = ( next.a > 0.999 ? bays : bays + 1.0 ) * along.x;
          vec4 copy = next.a > 0.999 ? next : after;
          bool front = vPlace.x > along.w - 0.1;
          bool street = !front || vPlace.y < along.z;
          if ( street && at.x < 0.5 && colour.a < 0.999 && copy.a > 0.999 ) {
            float extra = distance( vPlace, eye ) - distance( vPlace + vec3( 0.0, 0.0, moved ), eye );
            vec3 hazed = mix( copy.rgb, haze.rgb * sky / gain, 1.0 - exp( - max( extra, 0.0 ) * haze.a ) );
            colour = vec4( mix( hazed, colour.rgb, colour.a ), 1.0 );
          }
          if ( colour.a < 0.004 ) discard;
          gl_FragColor = vec4( colour.rgb * gain, colour.a );
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true,
      side: T.DoubleSide,
      // It lies just over the modelled ground, and must win against it however far away.
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -8,
    })
    // From a kilometre north, where the haze has all but swallowed it, to well past the junction south.
    const [north, south] = [-1100, 1400],
      lift = ground + 0.3
    const lawn = new T.Mesh(new T.PlaneGeometry(far - eye.x, south - north).rotateX(-Math.PI / 2), picture)
    lawn.position.set((eye.x + far) / 2, lift, (north + south) / 2)
    const wall = new T.Mesh(new T.PlaneGeometry(south - north, 1400).rotateY(-Math.PI / 2), picture)
    wall.position.set(far, lift + 700, (north + south) / 2)
    // Drawn before the room's glass, and hidden until the photograph has arrived.
    const sheets = [lawn, wall]
    for (const sheet of sheets) {
      sheet.renderOrder = -1
      sheet.visible = false
      group.add(sheet)
    }

    // The lamp post stands where it stands, as it was photographed, on a card that turns about the
    // pole to face whoever looks at it: from the window it is the photograph, and from elsewhere the
    // pole stays upright with the street moving behind it. Below where the photographs stop, the
    // pole is modelled down to the pavement.
    const post = outlook.post
    const standing = post
      ? (() => {
          const axis = (post.axis * Math.PI) / 180
          const reach = (kerb - eye.x) / Math.sin(axis)
          const foot = new T.Vector2(eye.x + Math.sin(axis) * reach, eye.z - Math.cos(axis) * reach)
          const [from, to, under, over] = [...post.bearing, ...post.rise].map((v) => (v * Math.PI) / 180)
          const card = new T.ShaderMaterial({
            uniforms: {
              map: { value: null },
              eye: { value: eye },
              axis: { value: axis },
              reach: { value: reach },
              span: { value: new T.Vector4(from, to, under, over) },
              gain: air.photo,
            },
            vertexShader: /* glsl */ `
              varying vec2 vSpot;
              void main() {
                vSpot = vec2( position.x, ( modelMatrix * vec4( position, 1.0 ) ).y );
                gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
              }`,
            // Each point of the card, so far to the side of the pole and so high, is where the
            // photograph saw it when the card faced the window.
            fragmentShader: /* glsl */ `
              uniform sampler2D map;
              uniform vec3 eye;
              uniform float axis;
              uniform float reach;
              uniform vec4 span;
              uniform float gain;
              varying vec2 vSpot;
              void main() {
                float bearing = axis + atan( vSpot.x, reach );
                float rise = atan( vSpot.y - eye.y, length( vec2( reach, vSpot.x ) ) );
                vec2 at = vec2( ( bearing - span.x ) / ( span.y - span.x ), ( rise - span.z ) / ( span.w - span.z ) );
                if ( at.x < 0.0 || at.x > 1.0 || at.y < 0.0 || at.y > 1.0 ) discard;
                vec4 colour = texture2D( map, at );
                if ( colour.a < 0.02 ) discard;
                gl_FragColor = vec4( colour.rgb * gain, colour.a );
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
              }`,
            transparent: true,
            side: T.DoubleSide,
          })
          const sideways = [from, to].map((b) => Math.tan(b - axis) * reach)
          const [base, top] = [under, over].map((r) => eye.y + Math.tan(r) * reach)
          const wide = sideways[1] - sideways[0] + 0.4
          const sheet = new T.Mesh(
            new T.PlaneGeometry(wide, top - base + 0.4).translate((sideways[0] + sideways[1]) / 2, 0, 0),
            card,
          )
          sheet.position.set(foot.x, (base + top) / 2, foot.y)
          // After the street's photograph, before the room's glass.
          sheet.renderOrder = -0.5
          sheet.visible = false
          sheet.onBeforeRender = (_renderer, _scene, camera) => {
            const from = camera.getWorldPosition(new T.Vector3())
            sheet.rotation.y = Math.atan2(from.x - foot.x, from.z - foot.y)
            sheet.updateMatrixWorld()
          }
          group.add(sheet)
          // Its thickness where the photograph shows it, and thicker at the foot, in its own grey.
          const tall = base + 0.02 - ground
          const pole = new T.Mesh(new T.CylinderGeometry(0.046, 0.075, tall, 16), flat(0x4a463f, 0.55))
          pole.position.set(foot.x, ground + tall / 2, foot.y)
          group.add(pole)
          return { card, sheet }
        })()
      : undefined

    const load = (url: string) =>
      new Promise<T.Texture | undefined>((done) =>
        new T.TextureLoader().load(
          url,
          (map) => {
            map.colorSpace = T.SRGBColorSpace
            map.anisotropy = 8
            done(map)
          },
          undefined,
          () => done(undefined),
        ),
      )
    arrived = Promise.all([load(outlook.url), post ? load(post.url) : undefined]).then(([street, cut]) => {
      const maps = [street, cut].filter((map): map is T.Texture => !!map)
      if (closed) return maps.forEach((map) => map.dispose())
      photos.push(...maps)
      if (street) {
        picture.uniforms.map.value = street
        for (const sheet of sheets) sheet.visible = true
      }
      if (cut && standing) {
        standing.card.uniforms.map.value = cut
        standing.sheet.visible = true
      }
    })
  }
  return {
    group,
    sky: heaven(outlook?.sky),
    air,
    // Settles once the photograph is in place, or is known not to be coming.
    arrived,
    close() {
      closed = true
      for (const map of photos) map.dispose()
    },
  }
}
