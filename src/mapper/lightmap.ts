import * as T from 'three'
import type { Fixture } from './furniture'
import type { DoorPlan, Layout } from './room'

// Edge of the lightmap in texels, and texels per metre of surface. The bake script
// and the tour both lay the atlas out with unwrap(), so they have to agree on these.
export const atlas = 2048
const density = 72,
  gap = 3
// A Blender light of one watt per square metre should read as this much in the tour,
// for a lightmap that stores it as `unit`.
export const exposure = 5.6
export const unit = 0.5

// The afternoon the daylight bake is lit for: as on the one the street was photographed on, with the
// sun behind cloud and the sky bright and even. Next door to the south stands a taller building, so
// on a clear afternoon the sun could not reach room 2 either. The sun stands so many degrees
// clockwise from north and above the horizon; it and the sky are as strong as this in Blender's
// units, and the sky has the colour `blue`. A sun stronger than nothing is drawn by the tour, with
// its shadows: a clear afternoon is sun 20, sky 3 and blue [0.7, 0.84, 1].
// In the browser a clear morning sun comes in through the east windows, low and warm, with the
// desks and chairs casting their shadows across the floor; ?sun=cloudy keeps it behind cloud. The
// bake, run outside a browser, stays the overcast one, so the sun's patches and shadows are drawn
// but not the light they bounce.
const morning =
  typeof location !== 'undefined' && new URLSearchParams(location.search).get('sun') !== 'cloudy'
export const afternoon = {
  azimuth: 208,
  elevation: 31,
  sun: 0,
  sky: 5,
  blue: [0.86, 0.9, 0.96],
  colour: 0xffe9cf,
  ...(morning && { azimuth: 108, elevation: 28, sun: 22, colour: 0xffdcb4 }),
}
// Where the sun is, as a direction in the tour's space: x east, y up, z south.
export function sunward({ azimuth, elevation } = afternoon) {
  const a = (azimuth * Math.PI) / 180,
    e = (elevation * Math.PI) / 180
  return new T.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e))
}

// A lightmap as the room's surfaces use it. By day the sun and its shadows are drawn live and
// the surfaces answer to them, so the map holds all the light except what comes straight from the sun.
export type Bake = { map: T.Texture; intensity: number; day?: boolean }

// Identifies the arrangement a lightmap was baked for. The tour falls back to live
// lighting when a partition, a door or a piece of furniture has moved since the bake.
// The concierge desk is left out of the bake and brings its own shadow, so it may move freely.
export function stamp(layout: Layout, doors: DoorPlan, items: Fixture[]) {
  const text = JSON.stringify([
    atlas,
    density,
    layout,
    doors,
    items
      .filter((f) => f.kind !== 'counter')
      .map((f) => [f.kind, f.x, f.y, f.z, f.width, f.depth, f.height, f.angle]),
  ])
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193)
  return (hash >>> 0).toString(16)
}

const baked = (mesh: T.Mesh) => [mesh.material].flat().some((m) => 'lightMap' in m && m.lightMap)

// Give every lightmapped surface its own patch of the atlas, in the order it was built.
// The floor and the ceiling are projected from above; each side of a wall gets a strip.
export function unwrap(group: T.Object3D) {
  let x = gap,
    y = gap,
    row = 0
  function place(width: number, height: number) {
    const w = Math.max(2, Math.ceil(width * density)),
      h = Math.max(2, Math.ceil(height * density))
    if (x + w + gap > atlas) {
      x = gap
      y += row + gap
      row = 0
    }
    if (y + h + gap > atlas) throw new Error('The lightmap atlas is full')
    const patch = { x, y, w, h }
    x += w + gap
    row = Math.max(row, h)
    return patch
  }
  const plans = new Map<string, ReturnType<typeof place>>()
  const point = new T.Vector3()
  for (const mesh of group.children) {
    if (!(mesh instanceof T.Mesh) || !baked(mesh)) continue
    const pos = mesh.geometry.getAttribute('position')
    const uv = new T.Float32BufferAttribute(pos.count * 2, 2)
    const plan: string | undefined = mesh.userData.plan
    if (plan) {
      // Shared by everything in the same plane, such as the carpet lying on the floor.
      if (!plans.has(plan)) plans.set(plan, place(14.1, 10.1))
      const patch = plans.get(plan)!
      mesh.updateMatrix()
      for (let i = 0; i < pos.count; i++) {
        point.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrix)
        uv.setXY(
          i,
          (patch.x + (point.x + 0.25) * density) / atlas,
          (patch.y + (point.z + 0.4) * density) / atlas,
        )
      }
    } else {
      const { width, height, depth } = (mesh.geometry as T.BoxGeometry).parameters
      // Box faces come in the order +x, -x, +y, -y, +z, -z with four corners each.
      const front = place(width, height)
      const patches = [place(depth, height), place(depth, height), front, front, front, place(width, height)]
      for (let i = 0; i < pos.count; i++) {
        const face = Math.floor(i / 4),
          patch = patches[face]
        const along = face < 2 ? pos.getZ(i) / depth : pos.getX(i) / width
        // The hidden top and bottom collapse onto one texel.
        const s = face === 2 || face === 3 ? 0.5 : along + 0.5,
          t = face === 2 || face === 3 ? 0.5 : pos.getY(i) / height + 0.5
        uv.setXY(i, (patch.x + 0.5 + s * (patch.w - 1)) / atlas, (patch.y + 0.5 + t * (patch.h - 1)) / atlas)
      }
    }
    mesh.geometry.setAttribute('uv1', uv)
  }
  return { used: y + row + gap }
}
