import * as T from 'three'

// What the windows of room 301 look out on, modelled after the street: the road below the
// east front, the arcade and towers across it, and the lower roofs to the south.
// Plan x runs east and z south, as indoors; the room's floor is the third storey.
// Nothing here is lit: every face carries its own daylight, so it costs no light per pixel.
const ground = -8.6
const road = { from: 18.5, to: 54.5 }
const arcade = 68

type Pen = CanvasRenderingContext2D
function paint(width: number, height: number, draw: (pen: Pen) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  draw(canvas.getContext('2d')!)
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}
const flat = (color: number) => new T.MeshBasicMaterial({ color })
const skin = (map: T.Texture) => new T.MeshBasicMaterial({ map })
// One storey and one bay of a facade, repeated across a face.
function storeys(wall: string, glass: string, shade: string, columns: number, rows: number) {
  const map = paint(64, 64, (pen) => {
    pen.fillStyle = wall
    pen.fillRect(0, 0, 64, 64)
    pen.fillStyle = glass
    pen.fillRect(7, 14, 50, 34)
    pen.fillStyle = shade
    pen.fillRect(7, 14, 50, 5)
    pen.fillRect(30, 14, 3, 34)
  })
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.repeat.set(columns, rows)
  return skin(map)
}

// The north wing: tall slits between cream pilasters over a granite base.
const pilasters = () =>
  paint(1024, 512, (pen) => {
    pen.fillStyle = '#ece6d8'
    pen.fillRect(0, 0, 1024, 512)
    pen.fillStyle = '#f7f3ea'
    pen.fillRect(0, 0, 1024, 26)
    pen.fillStyle = '#cfc8b8'
    pen.fillRect(0, 26, 1024, 5)
    for (let x = 40; x < 900; x += 62) {
      pen.fillStyle = '#3b4650'
      pen.fillRect(x, 70, 20, 285)
      pen.fillStyle = '#d8d1c1'
      pen.fillRect(x + 20, 70, 5, 285)
    }
    pen.fillStyle = '#5b5550'
    pen.fillRect(0, 372, 1024, 140)
    pen.fillStyle = '#48433f'
    pen.fillRect(0, 372, 1024, 10)
    for (let x = 30; x < 1000; x += 150) {
      pen.fillStyle = '#20262b'
      pen.fillRect(x, 420, 118, 92)
      pen.fillStyle = ['#e9e4d6', '#2e3338', '#d7b45a', '#f1efe9'][((x / 150) % 4) | 0]
      pen.fillRect(x, 396, 118, 20)
    }
    // The name runs down the corner by the arcade.
    pen.save()
    pen.translate(968, 100)
    pen.rotate(Math.PI / 2)
    pen.fillStyle = '#39414a'
    pen.font = "700 44px Georgia, 'Times New Roman', serif"
    pen.fillText('M-STREET', 0, 16)
    pen.restore()
  })
// The south wing: bays of green glass with shop signs across them.
const bays = () =>
  paint(1024, 512, (pen) => {
    pen.fillStyle = '#ebe5d7'
    pen.fillRect(0, 0, 1024, 512)
    pen.fillStyle = '#f7f3ea'
    pen.fillRect(0, 0, 1024, 26)
    const signs = ['#2c3138', '#e8c33d', '#f3f1ec', '#2c3138', '#c9d6d3', '#2c3138', '#f3f1ec']
    for (let i = 0, x = 26; x < 1000; x += 100, i++) {
      for (const [y, h] of [
        [62, 120],
        [214, 140],
      ]) {
        pen.fillStyle = '#4f8f92'
        pen.fillRect(x, y, 78, h)
        pen.fillStyle = '#6fb0b0'
        pen.fillRect(x, y, 78, h * 0.3)
        pen.fillStyle = '#e3ddce'
        pen.fillRect(x + 37, y, 4, h)
        pen.fillRect(x, y + h / 2, 78, 4)
      }
      pen.fillStyle = signs[i % signs.length]
      pen.fillRect(x - 4, 186, 86, 24)
    }
    pen.fillStyle = '#5b5550'
    pen.fillRect(0, 372, 1024, 140)
    for (let x = 24; x < 1000; x += 132) {
      pen.fillStyle = '#1f2529'
      pen.fillRect(x, 418, 104, 94)
      pen.fillStyle = ['#f4efe2', '#b8372e', '#e9e4d6', '#35506e'][((x / 132) % 4) | 0]
      pen.fillRect(x, 394, 104, 20)
    }
  })
// The recess between the wings: the arched window over the way in.
const gate = () =>
  paint(256, 512, (pen) => {
    pen.fillStyle = '#e7e0d1'
    pen.fillRect(0, 0, 256, 512)
    pen.fillStyle = '#4c8a8e'
    pen.beginPath()
    pen.moveTo(40, 330)
    pen.lineTo(40, 190)
    pen.arc(128, 190, 88, Math.PI, 0)
    pen.lineTo(216, 330)
    pen.fill()
    pen.strokeStyle = '#dfe8e4'
    pen.lineWidth = 3
    for (let i = 1; i < 6; i++) {
      const angle = Math.PI + (i * Math.PI) / 6
      pen.beginPath()
      pen.moveTo(128, 190)
      pen.lineTo(128 + Math.cos(angle) * 88, 190 + Math.sin(angle) * 88)
      pen.stroke()
    }
    for (const y of [190, 260]) pen.strokeRect(40, y, 176, 0.01)
    for (const x of [84, 128, 172]) pen.strokeRect(x, 190, 0.01, 140)
    pen.fillStyle = '#f4f0e6'
    pen.fillRect(20, 338, 216, 36)
    pen.fillStyle = '#3b4148'
    pen.font = "700 24px Georgia, 'Times New Roman', serif"
    pen.textAlign = 'center'
    pen.fillText('M-STREET', 128, 365)
    pen.fillStyle = '#23272b'
    pen.fillRect(40, 380, 176, 132)
  })
const asphalt = () =>
  paint(512, 512, (pen) => {
    pen.fillStyle = '#4d5157'
    pen.fillRect(0, 0, 512, 512)
    // Ten lanes: the canvas spans the road's width and one dash of its length.
    for (let lane = 1; lane < 10; lane++) {
      const x = (lane * 512) / 10
      pen.fillStyle = lane === 5 ? '#d9b648' : '#e6e7e4'
      if (lane === 5) (pen.fillRect(x - 5, 0, 3, 512), pen.fillRect(x + 2, 0, 3, 512))
      else pen.fillRect(x - 1.5, 0, 3, 290)
    }
  })

export function buildOutside() {
  const group = new T.Group()
  // +x, -x, +y, -y, +z, -z. The afternoon sun stands in the south-west.
  function block(
    x: number,
    z: number,
    width: number,
    length: number,
    height: number,
    faces: T.Material | T.Material[],
    base = ground,
  ) {
    const mesh = new T.Mesh(new T.BoxGeometry(width, height, length), faces)
    mesh.position.set(x + width / 2, base + height / 2, z + length / 2)
    group.add(mesh)
    return mesh
  }
  const sky = new T.Mesh(
    new T.SphereGeometry(900, 24, 16),
    new T.MeshBasicMaterial({
      side: T.BackSide,
      depthWrite: false,
      toneMapped: false,
      map: paint(8, 256, (pen) => {
        const fade = pen.createLinearGradient(0, 0, 0, 256)
        fade.addColorStop(0, '#2863c9')
        fade.addColorStop(0.32, '#4c8de0')
        fade.addColorStop(0.5, '#cfe3f6')
        fade.addColorStop(0.53, '#aab4b8')
        fade.addColorStop(1, '#8f979b')
        pen.fillStyle = fade
        pen.fillRect(0, 0, 8, 256)
      }),
    }),
  )
  sky.renderOrder = -1
  group.add(sky)

  // The street: pavement, ten lanes, and the plaza in front of the arcade.
  const floor = (x: number, z: number, width: number, length: number, material: T.Material, lift = 0) => {
    const mesh = new T.Mesh(new T.PlaneGeometry(width, length), material)
    mesh.rotation.x = -Math.PI / 2
    mesh.position.set(x + width / 2, ground + lift, z + length / 2)
    group.add(mesh)
  }
  floor(-400, -400, 900, 900, flat(0x9c9f9d))
  const lanes = asphalt()
  lanes.wrapT = T.RepeatWrapping
  lanes.repeat.set(1, 60)
  floor(road.from, -240, road.to - road.from, 480, skin(lanes), 0.02)
  floor(road.to, -240, arcade - road.to, 480, flat(0xcfcabd), 0.03)
  floor(12, -240, road.from - 12, 480, flat(0xbdb9ae), 0.03)
  // A crossing south of the room, as on the map.
  const stripes = paint(256, 64, (pen) => {
    pen.fillStyle = '#4d5157'
    pen.fillRect(0, 0, 256, 64)
    pen.fillStyle = '#e9eae7'
    for (let x = 6; x < 256; x += 22) pen.fillRect(x, 4, 12, 56)
  })
  floor(road.from, 30, road.to - road.from, 5, skin(stripes), 0.04)

  // The arcade across the road and the towers standing on it.
  const cream = flat(0xd9d2c2),
    creamShade = flat(0xb9b3a5),
    roof = flat(0xa9a79f)
  const height = 20
  block(arcade, -62, 34, 58, height, [creamShade, skin(pilasters()), roof, roof, cream, creamShade])
  block(arcade, 10, 34, 66, height, [creamShade, skin(bays()), roof, roof, cream, creamShade])
  block(arcade + 9, -4, 25, 14, height - 3, [creamShade, skin(gate()), roof, roof, cream, creamShade])
  // The first is dark glass on the face we see, the second pale; a third stands further back.
  const tower = (x: number, z: number, width: number, length: number, tall: number, dark: boolean) => {
    const face = dark
      ? storeys('#dfe1e0', '#36424e', '#262f38', width / 3.4, tall / 3)
      : storeys('#eeede8', '#7d8d99', '#5d6c78', width / 3.4, tall / 3)
    const side = storeys('#cfd0cd', '#6f7f8b', '#56646f', length / 3.4, tall / 3)
    block(x, z, width, length, tall, [side, face, roof, roof, side, side], ground + height)
  }
  tower(arcade + 12, -44, 26, 30, 150, true)
  tower(arcade + 14, 22, 28, 34, 165, false)
  tower(arcade + 70, -8, 22, 22, 120, false)

  // Lower roofs to the south, and housing blocks far off in the haze.
  const plain = storeys('#d6d2c8', '#6f7d86', '#59666e', 9, 3)
  block(-6, 21, 26, 30, 8, [plain, plain, flat(0x8f918c), roof, plain, plain])
  block(2, 27, 3, 2.4, 1.5, flat(0xc4c6c4), ground + 8)
  block(9, 33, 5, 3, 1.1, flat(0xb4b7b6), ground + 8)
  const haze = storeys('#c9d3dc', '#9eb0c0', '#93a5b5', 8, 22)
  for (const [x, z, w, l, tall] of [
    [-60, 150, 40, 14, 62],
    [0, 190, 44, 14, 78],
    [58, 160, 40, 14, 70],
    [-130, 110, 40, 14, 56],
    [125, 170, 16, 40, 84],
    [150, -150, 18, 44, 90],
    [-90, -170, 44, 14, 60],
  ])
    block(x, z, w, l, tall, haze)

  // Street trees on both pavements, shrubs in the plaza, and trees on the arcade's roof garden.
  const spots: [number, number, number, number][] = []
  for (let z = -150; z <= 150; z += 9) {
    spots.push([16.2, z + 2, ground, 1])
    spots.push([road.to + 2.4, z, ground, 1.1])
    if (z % 2) spots.push([arcade - 3.5, z + 4, ground, 0.55])
  }
  for (const z of [-50, -41, -30, -19, 16, 28, 41, 55, 66]) spots.push([arcade + 5, z, ground + height, 0.8])
  const crowns = new T.InstancedMesh(new T.IcosahedronGeometry(1, 1), flat(0xffffff), spots.length * 2)
  const trunks = new T.InstancedMesh(new T.CylinderGeometry(0.12, 0.16, 1, 6), flat(0x5d4a3a), spots.length)
  const greens = [0x4f8a3c, 0x5f9a45, 0x3f7a39, 0x6aa24e]
  const place = new T.Object3D()
  spots.forEach(([x, z, base, size], i) => {
    const tall = 3.4 * size
    place.position.set(x, base + tall / 2, z)
    place.scale.set(size, tall, size)
    place.updateMatrix()
    trunks.setMatrixAt(i, place.matrix)
    // Two overlapping tufts make a crown that is not a ball.
    for (const part of [0, 1]) {
      const wide = (part ? 1.5 : 2) * size
      place.position.set(
        x + part * 0.7 * size,
        base + tall + (part ? 1.5 : 0.6) * size,
        z - part * 0.5 * size,
      )
      place.scale.set(wide, wide * 0.85, wide)
      place.updateMatrix()
      crowns.setMatrixAt(i * 2 + part, place.matrix)
      crowns.setColorAt(i * 2 + part, new T.Color(greens[(i + part * 2) % greens.length]))
    }
  })
  group.add(crowns, trunks)

  // A few cars, parked in time.
  const paints = [0xf2f2ef, 0x2c3036, 0xb9bec4, 0x8c2f2a, 0x38506f, 0xf2f2ef, 0x1f2226]
  const lane = (road.to - road.from) / 10
  ;[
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
  ].forEach(([n, z], i) => {
    const x = road.from + lane * n + lane / 2 - 0.9
    block(x, z, 1.8, 4.4, 0.75, flat(paints[i % paints.length]), ground + 0.3)
    block(x + 0.12, z + 1, 1.56, 2.3, 0.6, flat(0x27323c), ground + 1.05)
  })
  return group
}
