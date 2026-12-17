import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import type { Fixture, Kind } from './furniture'
import { walkArea } from './navigation'
import type { Layout } from './room'

// A workstation in the shapes it has in the room, for the afternoon look: the moulded chair,
// the laminate desk with its plywood edge, the keys of the keyboard. models() draws the same
// fixtures as boxes; these follow the same editable bounding box, in metres rather than fractions,
// so a wider desk gets a longer top and not a bigger keyboard.
export const shaped: readonly Kind[] = ['desk', 'chair', 'pc', 'monitor', 'display']
// The two classrooms are furnished alike. Room 1 has other chairs, so it keeps its boxes.
export const finer = (layout: Layout, f: Fixture) =>
  shaped.includes(f.kind) && ['방 2', '방 3'].includes(walkArea(layout, f))

type Pen = CanvasRenderingContext2D
// Drawn once and kept. Disposing a sheet along with its room only frees it until it is next drawn.
const sheets = new Map<string, T.Texture>()
function sheet(
  name: string,
  width: number,
  height: number,
  colour: boolean,
  draw: (pen: Pen, random: () => number) => void,
) {
  let made = sheets.get(name)
  if (!made) {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    let seed = 301
    draw(canvas.getContext('2d')!, () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296)
    made = new T.CanvasTexture(canvas)
    made.colorSpace = colour ? T.SRGBColorSpace : T.NoColorSpace
    made.wrapS = made.wrapT = T.RepeatWrapping
    made.anisotropy = 8
    sheets.set(name, made)
  }
  return made
}

// The printed grain of the laminate, running along the desk. One call gives its colour and another
// how matt it is; both draw the same streaks, so the sheen follows the print.
function grain(name: string, base: number, spread: number, colour: boolean) {
  return sheet(name, 512, 512, colour, (pen, random) => {
    pen.fillStyle = `rgb(${base},${base},${base + (colour ? 3 : 0)})`
    pen.fillRect(0, 0, 512, 512)
    for (let i = 0; i < 1500; i++) {
      const x = random() * 512 - 60,
        y = random() * 512,
        long = 30 + random() * 260
      const tone = Math.round(base + (random() - 0.5) * 2 * spread)
      pen.strokeStyle = `rgba(${tone},${tone},${tone},${0.25 + random() * 0.35})`
      pen.lineWidth = 0.5 + random() * 1.2
      pen.beginPath()
      pen.moveTo(x, y)
      pen.quadraticCurveTo(x + long / 2, y + (random() - 0.5) * 3, x + long, y + (random() - 0.5) * 2)
      pen.stroke()
    }
    if (colour) return
    // Where a hand or a cloth has been, the top is a little glossier.
    for (let i = 0; i < 9; i++) {
      const x = random() * 512,
        y = random() * 512,
        r = 40 + random() * 90
      const wipe = pen.createRadialGradient(x, y, 0, x, y, r)
      wipe.addColorStop(0, 'rgba(70,70,70,0.3)')
      wipe.addColorStop(1, 'rgba(70,70,70,0)')
      pen.fillStyle = wipe
      pen.fillRect(x - r, y - r, r * 2, r * 2)
    }
  })
}
// The cut edge of birch plywood: thin plies, alternately pale and brown where the grain turns.
const plies = () =>
  sheet('plies', 256, 64, true, (pen, random) => {
    for (let i = 0; i < 9; i++) {
      pen.fillStyle = i % 2 ? '#a3835b' : '#d3bd92'
      pen.fillRect(0, (i * 64) / 9, 256, 64 / 9 + 1)
    }
    for (let i = 0; i < 500; i++) {
      pen.fillStyle = random() < 0.5 ? 'rgba(255,240,205,0.16)' : 'rgba(90,60,30,0.14)'
      pen.fillRect(random() * 256, random() * 64, 2 + random() * 14, 1)
    }
  })
// The front of the tower: a drive bay, the power button, and a grille of slots below.
const fascia = () =>
  sheet('fascia', 128, 320, true, (pen) => {
    pen.fillStyle = '#17181b'
    pen.fillRect(0, 0, 128, 320)
    pen.fillStyle = '#0c0d0f'
    pen.fillRect(10, 24, 108, 3)
    pen.fillRect(10, 62, 108, 3)
    for (let y = 104; y < 300; y += 7) for (let x = 16; x < 112; x += 12) pen.fillRect(x, y, 8, 3)
    pen.strokeStyle = '#3a3c41'
    pen.lineWidth = 2
    pen.beginPath()
    pen.arc(98, 46, 6, 0, Math.PI * 2)
    pen.stroke()
  })

// Every key of a full keyboard as [left edge, row, width, rows deep], counted in keys: the main
// block, then the navigation keys and the number pad.
const keys: [number, number, number, number][] = []
function strip(row: number, from: number, widths: number[]) {
  let x = from
  for (const w of widths) {
    if (w > 0) keys.push([x, row, w, 1])
    x += Math.abs(w)
  }
}
const run = (n: number) => Array<number>(n).fill(1)
strip(0, 0, [1, -1, ...run(4), -0.5, ...run(4), -0.5, ...run(4)])
strip(1, 0, [...run(13), 2])
strip(2, 0, [1.5, ...run(12), 1.5])
strip(3, 0, [1.75, ...run(11), 2.25])
strip(4, 0, [2.25, ...run(10), 2.75])
strip(5, 0, [1.25, 1.25, 1.25, 6.25, 1.25, 1.25, 1.25, 1.25])
for (const row of [0, 1, 2, 5]) strip(row, 15.3, run(3))
strip(4, 16.3, [1])
for (const row of [1, 2, 3, 4]) strip(row, 18.6, run(3))
strip(1, 21.6, [1])
strip(5, 18.6, [2, 1])
keys.push([21.6, 2, 1, 2], [21.6, 4, 1, 2])
const key = 0.0186

// A keycap one unit square and one tall: four sloping sides and the top.
function cap() {
  const s = 0.5,
    t = 0.36
  const base = [
    [-s, -s],
    [s, -s],
    [s, s],
    [-s, s],
  ]
  const points: number[] = []
  base.forEach(([x, z], i) => {
    const [x2, z2] = base[(i + 1) % 4]
    const lift = (v: number) => (v / s) * t
    // Seen from outside, each side runs anticlockwise.
    points.push(
      x2,
      0,
      z2,
      x,
      0,
      z,
      lift(x),
      1,
      lift(z),
      x2,
      0,
      z2,
      lift(x),
      1,
      lift(z),
      lift(x2),
      1,
      lift(z2),
    )
  })
  points.push(-t, 1, -t, -t, 1, t, t, 1, t, -t, 1, -t, t, 1, t, t, 1, -t)
  const geometry = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(points, 3))
  geometry.computeVertexNormals()
  return geometry
}

// A mouse: highest under the palm, falling away to the buttons, and narrower there.
function mouse() {
  const geometry = new T.SphereGeometry(1, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2)
  const at = geometry.getAttribute('position')
  for (let i = 0; i < at.count; i++) {
    const z = at.getZ(i)
    at.setXYZ(i, at.getX(i) * (0.031 + 0.003 * z), at.getY(i) * (0.026 + 0.007 * z), z * 0.052)
  }
  geometry.computeVertexNormals()
  return geometry
}

// A flat piece with round corners, lying on the desk.
function tablet(width: number, length: number, radius: number, thick: number) {
  const x = width / 2,
    y = length / 2
  const outline = new T.Shape()
    .moveTo(-x + radius, -y)
    .lineTo(x - radius, -y)
    .quadraticCurveTo(x, -y, x, -y + radius)
    .lineTo(x, y - radius)
    .quadraticCurveTo(x, y, x - radius, y)
    .lineTo(-x + radius, y)
    .quadraticCurveTo(-x, y, -x, y - radius)
    .lineTo(-x, -y + radius)
    .quadraticCurveTo(-x, -y, -x + radius, -y)
  return new T.ExtrudeGeometry(outline, { depth: thick, bevelEnabled: false, curveSegments: 5 }).rotateX(
    -Math.PI / 2,
  )
}

// The chair's one-piece shell. Its section runs from the front lip along the seat and up the back;
// across, it is dished towards the sitter, more so where the seat turns into the back.
function shell(w: number, d: number, h: number) {
  const path = new T.CatmullRomCurve3(
    [
      [-0.47, 0.535],
      [-0.4, 0.558],
      [-0.2, 0.556],
      [0.05, 0.542],
      [0.22, 0.548],
      [0.33, 0.6],
      [0.39, 0.71],
      [0.43, 0.85],
      [0.475, 0.995],
    ].map(([z, y]) => new T.Vector3(0, y * h, z * d)),
    false,
    'centripetal',
  )
  const length = path.getLength()
  const rows = 44,
    cols = 14,
    thick = 0.007,
    n = cols + 1
  const face: number[] = []
  for (let j = 0; j <= rows; j++) {
    // Rows crowd towards both ends, where the outline turns its corners.
    const s = 0.5 - 0.5 * Math.cos((Math.PI * j) / rows)
    const at = path.getPointAt(s),
      along = path.getTangentAt(s)
    const out = new T.Vector3(0, along.z, -along.y)
    // Widest across the seat and narrower up the back, with a round corner at each end.
    const full = (w / 2) * (0.96 - 0.2 * T.MathUtils.smoothstep(s, 0.45, 0.95))
    let half = full
    for (const [edge, r] of [
      [s * length, 0.07],
      [(1 - s) * length, 0.1],
    ])
      if (edge < r) half -= r - Math.sqrt(r * r - (r - edge) ** 2)
    half = Math.max(half, 0.02)
    const dish = 0.014 + 0.03 * T.MathUtils.smoothstep(s, 0.3, 0.6)
    for (let i = 0; i <= cols; i++) {
      // The dish follows the distance from the middle, so the round corners stay in the same surface.
      const x = ((i / cols) * 2 - 1) * half,
        lift = dish * (x / full) ** 2
      face.push(x, at.y + out.y * lift, at.z + out.z * lift)
    }
  }
  const grid: number[] = []
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const a = j * n + i
      grid.push(a, a + n, a + 1, a + 1, a + n, a + n + 1)
    }
  // The underside is the top moved back by the thickness of the plastic.
  const top = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(face, 3))
  top.setIndex(grid)
  top.computeVertexNormals()
  const normals = top.getAttribute('normal').array
  top.dispose()
  const count = face.length / 3
  const index = [...grid]
  for (let k = 0; k < grid.length; k += 3)
    index.push(grid[k] + count, grid[k + 2] + count, grid[k + 1] + count)
  // Once round the outline. The rim shares its corners with both faces, which rounds it off.
  const rim = [
    ...Array.from({ length: cols }, (_, i) => i),
    ...Array.from({ length: rows }, (_, j) => j * n + cols),
    ...Array.from({ length: cols }, (_, i) => rows * n + cols - i),
    ...Array.from({ length: rows }, (_, j) => (rows - j) * n),
  ]
  rim.forEach((p, k) => {
    const q = rim[(k + 1) % rim.length]
    index.push(p, q, q + count, p, q + count, p + count)
  })
  const geometry = new T.BufferGeometry().setAttribute(
    'position',
    new T.Float32BufferAttribute([...face, ...face.map((v, k) => v - normals[k] * thick)], 3),
  )
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  return geometry
}

export function shapes(items: Fixture[]) {
  const group = new T.Group()
  type Look = T.Material | T.Material[]
  const bins = new Map<string, { geometry: T.BufferGeometry; look: Look; at: T.Matrix4[]; ids: string[] }>()
  const paint = (
    name: string,
    color: number,
    roughness: number,
    more: T.MeshStandardMaterialParameters = {},
  ) => Object.assign(new T.MeshStandardMaterial({ color, roughness, ...more }), { name })
  // Laminate is the desk top, lacquer its steel frame; the rest is the plastic of chairs and machines.
  const laminate = paint('laminate', 0xffffff, 1, {
    map: grain('laminate', 42, 13, true),
    roughnessMap: grain('laminate matt', 138, 36, false),
  })
  const ply = paint('ply', 0xffffff, 0.7, { map: plies() })
  const lacquer = paint('lacquer', 0x3d4045, 0.66)
  const moulded = paint('moulded', 0x1b1c1e, 0.52)
  const casing = paint('casing', 0x18191b, 0.46)
  const bezel = paint('bezel', 0x0e0f10, 0.28)
  const keycap = paint('keycap', 0x1d1e20, 0.42)
  const cloth = paint('cloth', 0x121315, 1)
  const stitch = paint('stitch', 0xc22a26, 0.9)
  const tyre = paint('tyre', 0x232427, 0.8)
  const front = paint('front', 0xffffff, 0.5, { map: fascia() })
  const lamp = Object.assign(new T.MeshBasicMaterial({ color: new T.Color(0x44e7cf).multiplyScalar(2.4) }), {
    name: 'lamp',
  })

  const upright = new T.Vector3(0, 1, 0),
    whole = new T.Vector3(1, 1, 1)
  const place = (x: number, y: number, z: number, lean = 0, turn = 0, roll = 0, scale = whole) =>
    new T.Matrix4().compose(
      new T.Vector3(x, y, z),
      new T.Quaternion().setFromEuler(new T.Euler(lean, turn, roll)),
      scale,
    )
  const sides = [-1, 1]
  for (const f of items) {
    const { width: w, height: h, depth: d } = f
    const parent = new T.Matrix4().makeRotationY((-f.angle * Math.PI) / 180).setPosition(f.x, f.z, f.y)
    // One geometry for each name, drawn wherever a fixture has that part.
    function part(name: string, form: () => T.BufferGeometry, look: Look, at: T.Matrix4) {
      let bin = bins.get(name)
      if (!bin) bins.set(name, (bin = { geometry: form(), look, at: [], ids: [] }))
      bin.at.push(parent.clone().multiply(at))
      bin.ids.push(f.id)
    }
    // A block with eased edges, centred where `at` puts it.
    function block(look: Look, a: number, b: number, c: number, radius: number, at: T.Matrix4, steps = 1) {
      const name = [[look].flat()[0].name, a, b, c, radius].map((v) => (+v ? (+v).toFixed(4) : v)).join(' ')
      part(name, () => new RoundedBoxGeometry(a, b, c, steps, radius), look, at)
    }
    // A round bar from one point to another, thicker at the end it starts from.
    function bar(name: string, thick: number, thin: number, from: T.Vector3, to: T.Vector3, look: Look) {
      const span = to.clone().sub(from)
      part(
        name,
        () => new T.CylinderGeometry(thin, thick, 1, 12),
        look,
        new T.Matrix4().compose(
          from.clone().add(to).multiplyScalar(0.5),
          new T.Quaternion().setFromUnitVectors(upright, span.clone().normalize()),
          new T.Vector3(1, span.length(), 1),
        ),
      )
    }
    switch (f.kind) {
      case 'desk': {
        // Desker desk: black laminate on birch plywood, on a frame of square steel tube.
        const slab = 0.024,
          tube = 0.04,
          inset = 0.03
        block([ply, ply, laminate, casing, ply, ply], w, slab, d, 0.0012, place(0, h - slab / 2, 0))
        for (const s of sides) {
          for (const t of sides)
            block(
              lacquer,
              tube,
              h - slab,
              tube,
              0.004,
              place(s * (w / 2 - inset), (h - slab) / 2, t * (d / 2 - inset)),
            )
          block(
            lacquer,
            w - 2 * inset - tube,
            0.04,
            0.02,
            0.003,
            place(0, h - slab - 0.02, s * (d / 2 - inset)),
          )
          block(
            lacquer,
            0.02,
            0.04,
            d - 2 * inset - tube,
            0.003,
            place(s * (w / 2 - inset), h - slab - 0.02, 0),
          )
        }
        // What lies on it keeps its own size, and its place in front of the monitor.
        const fit = Math.min(1, w / 0.9),
          near = Math.min(0.14, d / 2 - 0.1)
        // The keyboard stands on its feet: the far edge is higher.
        const board = place(-0.117 * fit, h, near, 0.07)
        block(casing, 0.44, 0.016, 0.15, 0.005, board.clone().multiply(place(0, 0.0135, 0)), 2)
        for (const [left, row, wide, deep] of keys)
          part(
            'key',
            cap,
            keycap,
            board
              .clone()
              .multiply(
                place(
                  (left + wide / 2 - 11.3) * key,
                  0.021,
                  -0.058 + (row ? 0.4 : 0) * key + (row + (deep - 1) / 2) * key,
                  0,
                  0,
                  0,
                  new T.Vector3(wide * key - 0.0022, 0.0075, deep * key - 0.0022),
                ),
              ),
          )
        // The mouse on its black pad with the red stitched edge.
        const pad = place(0.279 * fit, h, near)
        part('pad edge', () => tablet(0.26, 0.21, 0.014, 0.003), stitch, pad)
        part('pad', () => tablet(0.252, 0.202, 0.011, 0.0034), cloth, pad)
        const hand = pad.clone().multiply(place(-0.012, 0.0034, 0.012, 0, 0.14))
        part('mouse', mouse, casing, hand)
        part(
          'wheel',
          () => new T.CylinderGeometry(0.008, 0.008, 0.006, 12).rotateZ(Math.PI / 2),
          keycap,
          hand.clone().multiply(place(0, 0.0142, -0.022)),
        )
        break
      }
      case 'chair': {
        part(['shell', w, d, h].join(' '), () => shell(w, d, h), moulded, place(0, 0, 0))
        // Four steel legs, splayed: the back pair reach further out than the front.
        for (const s of sides) {
          bar(
            'leg',
            0.0105,
            0.0075,
            new T.Vector3(s * 0.3 * w, 0.552 * h, -0.26 * d),
            new T.Vector3(s * 0.4 * w, 0, -0.42 * d),
            casing,
          )
          bar(
            'leg',
            0.0105,
            0.0075,
            new T.Vector3(s * 0.3 * w, 0.545 * h, 0.2 * d),
            new T.Vector3(s * 0.42 * w, 0, 0.44 * d),
            casing,
          )
        }
        break
      }
      case 'monitor': {
        // The panel's face stays where screens() draws the picture, just in front of it.
        const tall = 0.8 * h,
          thin = 0.013,
          face = 0.0585 * d
        block(bezel, w, tall, thin, 0.004, place(0, 0.2 * h + tall / 2, face - thin / 2), 2)
        block(casing, w * 0.62, tall * 0.6, 0.03, 0.012, place(0, 0.2 * h + tall / 2, face - thin - 0.011), 2)
        block(casing, 0.05, 0.6 * h, 0.014, 0.004, place(0, 0.3 * h, -0.045, 0.1))
        block(casing, Math.min(0.23, w * 0.42), 0.008, d * 0.86, 0.003, place(0, 0.004, -0.006))
        break
      }
      case 'pc': {
        block(casing, w, h, d, 0.006, place(0, h / 2, 0), 2)
        part(
          ['fascia', w, h].join(' '),
          () => new T.PlaneGeometry(w * 0.9, h * 0.95),
          front,
          place(0, h / 2, d / 2 + 0.0006),
        )
        part(
          'lamp',
          () => new T.BoxGeometry(0.012, 0.004, 0.002),
          lamp,
          place(-0.27 * w, 0.838 * h, d / 2 + 0.001),
        )
        // It stands clear of the floor on four feet.
        if (f.z > 0.005 && f.z < 0.08)
          for (const s of sides)
            for (const t of sides)
              block(tyre, 0.03, f.z, 0.04, 0.004, place(s * (w / 2 - 0.03), -f.z / 2, t * (d / 2 - 0.05)))
        break
      }
      case 'display': {
        // A television on a trolley: two rails on castors, two posts, and a shelf for what plugs into it.
        const rail = 0.31 * w
        for (const s of sides) {
          block(lacquer, 0.05, 0.035, d, 0.006, place(s * rail, 0.0775, 0))
          block(lacquer, 0.045, 0.7 * h, 0.028, 0.005, place(s * 0.09 * w, 0.095 + 0.35 * h, -0.03))
          for (const t of sides)
            part(
              'castor',
              () => new T.CylinderGeometry(0.03, 0.03, 0.024, 16).rotateZ(Math.PI / 2),
              tyre,
              place(s * rail, 0.03, t * (d / 2 - 0.04)),
            )
        }
        block(lacquer, 2 * rail, 0.035, 0.05, 0.006, place(0, 0.0775, -0.03))
        block(lacquer, 0.56 * w, 0.014, 0.6 * d, 0.004, place(0, 0.28 * h, 0.01))
        const tall = 0.48 * h,
          thin = 0.028,
          face = 0.0955 * d
        block(bezel, w, tall, thin, 0.006, place(0, 0.52 * h + tall / 2, face - thin / 2), 2)
        block(
          casing,
          0.8 * w,
          0.62 * tall,
          0.04,
          0.016,
          place(0, 0.52 * h + tall / 2, face - thin - 0.014),
          2,
        )
        block(lacquer, 0.3 * w, 0.3 * tall, 0.02, 0.004, place(0, 0.52 * h + tall * 0.45, -0.022))
        break
      }
    }
  }
  for (const { geometry, look, at, ids } of bins.values()) {
    const mesh = new T.InstancedMesh(geometry, look, at.length)
    mesh.userData.ids = ids
    mesh.castShadow = true
    mesh.receiveShadow = true
    at.forEach((matrix, i) => mesh.setMatrixAt(i, matrix))
    group.add(mesh)
  }
  return group
}
