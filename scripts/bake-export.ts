// npm run bake: writes the tour's room as plain triangles and has Blender bake its
// lighting into src/tour/lightmap.jpg. Set BLENDER if blender is not on the PATH.
// npm run bake -- 301-tour.json bakes the exported arrangement instead of the default.
// npm run bake -- 301-tour.json --day bakes it for the afternoon, into src/tour/lightmap-day.jpg:
// the sky through the windows, the lamps, and the sunlight once it has bounced. A number is the sample count.
// The lightmap coordinates come from the same unwrap() the tour runs, so they match.
import { spawnSync } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import * as T from 'three'

// The scene and the furniture draw their textures on canvases. Their pixels do not matter for a
// bake: every drawing call does nothing, and what one returns serves wherever an answer is wanted.
// A setting such as the font reads back as it was set.
const answer = { width: 1, addColorStop() {} }
const context = new Proxy({} as Record<string | symbol, unknown>, {
  get: (kept, key) => (key in kept ? kept[key] : key === 'canvas' ? undefined : () => answer),
  set: (kept, key, value) => ((kept[key] = value), true),
})
Object.assign(globalThis, {
  document: { createElement: () => ({ width: 0, height: 0, getContext: () => context }) },
})

const { buildRoom, fixtures } = await import('../src/mapper/scene')
const { models } = await import('../src/mapper/models')
const { finer, shapes } = await import('../src/mapper/shapes')
const { neighbour } = await import('../src/mapper/street')
const { initial, publicTour, tourSchema } = await import('../src/mapper/project')
const { afternoon, atlas, stamp, sunward } = await import('../src/mapper/lightmap')
const { ceiling } = await import('../src/mapper/room')

const options = process.argv.slice(2)
const file = options.find((o) => o.endsWith('.json'))
const day = options.includes('--day')
const target = day ? 'src/tour/lightmap-day.jpg' : 'src/tour/lightmap.jpg'
const { layout, doors, furniture } = file
  ? tourSchema.parse(JSON.parse(await readFile(file, 'utf8')))
  : publicTour(initial)
const room = buildRoom(layout, doors, true, true, furniture, true, new T.Texture(), {
  map: new T.Texture(),
  intensity: 1,
  day,
})

const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
// Average colour of a finish, so that light bouncing off it picks up the right tint.
function albedo(material: T.Material) {
  const color = 'color' in material ? (material.color as T.Color) : new T.Color(1, 1, 1)
  const data = 'map' in material ? (material.map as T.Texture | null)?.image?.data : undefined
  const mean = [1, 1, 1]
  if (data instanceof Uint8Array)
    for (let c = 0; c < 3; c++) {
      let sum = 0
      for (let i = c; i < data.length; i += 4 * 97) sum += linear(data[i] / 255)
      mean[c] = sum / Math.ceil(data.length / (4 * 97))
    }
  return [color.r * mean[0], color.g * mean[1], color.b * mean[2]]
}
type Part = { color: number[]; positions: number[]; uvs?: number[]; index: number[] }
const surfaces: Part[] = [],
  blockers: Part[] = []
const point = new T.Vector3()
for (const mesh of room.children) {
  if (!(mesh instanceof T.Mesh)) continue
  const material: T.Material = [mesh.material].flat()[0]
  // Glass lets the daylight in, and the lamps are replaced by Blender lights.
  if (material.transparent || ('emissiveIntensity' in material && Number(material.emissiveIntensity) > 1))
    continue
  const { geometry } = mesh
  const pos = geometry.getAttribute('position'),
    uv = geometry.getAttribute('uv1')
  const lit = 'lightMap' in material && material.lightMap
  // The carpet lies on the floor and shares its patch; baking both would fight.
  if (lit && geometry instanceof T.ShapeGeometry) continue
  mesh.updateMatrix()
  const positions: number[] = []
  for (let i = 0; i < pos.count; i++)
    positions.push(...point.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrix).toArray())
  const index = geometry.index ? [...geometry.index.array] : positions.map((_, i) => i).slice(0, pos.count)
  const part: Part = { color: albedo(material), positions, index }
  if (lit) surfaces.push({ ...part, uvs: [...(uv.array as Float32Array)] })
  else blockers.push(part)
}
// Furniture only casts shadows and bounces light; it keeps its live shading in the tour. By day the
// classrooms' workstations are baked in the shapes the tour draws them in, the rest as boxes.
const fine = day ? furniture.filter((f) => finer(layout, f)) : []
const set = models(furniture.filter((f) => !fine.includes(f)))
const cube = new T.BoxGeometry()
const matrix = new T.Matrix4(),
  tone = new T.Color()
function block(geometry: T.BufferGeometry, place: T.Matrix4, color: number[]) {
  const pos = geometry.getAttribute('position')
  const positions: number[] = []
  for (let i = 0; i < pos.count; i++)
    positions.push(...point.fromBufferAttribute(pos, i).applyMatrix4(place).toArray())
  const index = geometry.index ? [...geometry.index.array] : [...Array(pos.count).keys()]
  blockers.push({ color, positions, index })
}
for (let n = 0; n < set.count; n++) {
  set.getMatrixAt(n, matrix)
  set.getColorAt(n, tone)
  block(cube, matrix, tone.toArray())
}
if (fine.length) {
  const group = shapes(fine)
  group.updateMatrixWorld(true)
  group.traverse((item) => {
    if (!(item instanceof T.InstancedMesh) || !(item.material instanceof T.MeshStandardMaterial)) return
    // Keys, the mouse's wheel and the like are too small to shade anything.
    item.geometry.computeBoundingSphere()
    if (item.geometry.boundingSphere!.radius < 0.03) return
    const color = albedo(item.material)
    for (let n = 0; n < item.count; n++) {
      item.getMatrixAt(n, matrix)
      if (item.instanceColor) item.getColorAt(n, tone)
      const own = item.instanceColor ? color.map((v, c) => v * tone.toArray()[c]) : color
      block(item.geometry, matrix.premultiply(item.matrixWorld), own)
    }
  })
}
// By day the building next door shades the south window, and its pale stone gives some light back.
if (day) {
  const { west, east, north, south, bottom, top } = neighbour
  block(
    cube,
    new T.Matrix4().compose(
      new T.Vector3((west + east) / 2, (bottom + top) / 2, (north + south) / 2),
      new T.Quaternion(),
      new T.Vector3(east - west, top - bottom, south - north),
    ),
    [0.5, 0.45, 0.4],
  )
}
await mkdir('output/bake', { recursive: true })
await writeFile(
  'output/bake/scene.json',
  JSON.stringify({
    atlas,
    ceiling,
    stamp: stamp(layout, doors, furniture),
    lights: fixtures(layout, true),
    ...(day
      ? {
          sun: {
            toward: sunward().toArray(),
            color: new T.Color(afternoon.colour).toArray(),
            sun: afternoon.sun,
            sky: afternoon.sky,
            blue: afternoon.blue,
          },
        }
      : {}),
    surfaces,
    blockers,
  }),
)
console.log(surfaces.length + ' baked surfaces, ' + blockers.length + ' blockers')
const { status } = spawnSync(
  process.env.BLENDER ?? 'blender',
  [
    '-b',
    '-P',
    'scripts/bake.py',
    '--',
    'output/bake/scene.json',
    target,
    ...options.filter((o) => /^\d+$/.test(o)),
  ],
  { stdio: 'inherit' },
)
process.exit(status ?? 1)
