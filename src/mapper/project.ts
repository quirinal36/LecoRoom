import { z } from 'zod'
import { furnitureSchema, furnish, maxTourBytes } from './furniture'
import {
  ceiling,
  depth,
  footprint,
  inside,
  sketch,
  topWidth,
  validLayout,
  validDoors,
  defaultDoors,
  glassSides,
  glassPassageDefaults,
  fitGlassPassage,
  fitDoors,
  fitPassage,
  round,
  type DoorPlan,
} from './room'

export const ids = ['A', 'B', 'C', 'D', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M'] as const
export type Id = (typeof ids)[number]
export const files = '../room_imgs/'
export const pdf = '301호_평면도.pdf'
export const photo = (id: Id) => id + '.jpg'

const cameraSchema = z
  .object({
    id: z.enum(ids),
    x: z.number().min(0).max(topWidth),
    y: z.number().min(0).max(depth),
    height: z
      .number()
      .min(0.1)
      .max(ceiling - 0.05),
    heading: z.number().min(0).lt(360),
    pitch: z.number().min(-85).max(85),
    hfov: z.number().min(20).max(145),
    confirmed: z.boolean(),
  })
  .refine(inside)
export type Camera = z.infer<typeof cameraSchema>

function estimate(id: Id, x: number, y: number, heading: number): Camera {
  // 13 mm full-frame equivalent in the JPEG metadata. The actual crop is unknown.
  return { id, x, y, heading, height: 1.5, pitch: -8, hfov: 108, confirmed: false }
}
const glassLayout = z.object({
  lobby: z.number(),
  left: z.number(),
  top: z.number(),
  right: z.number(),
  bottom: z.number(),
})
const layoutV3 = glassLayout.extend({
  west2: z.number(),
  west3: z.number(),
  north2: z.number(),
  south3: z.number(),
  attached: z.boolean(),
})
const layoutV4 = layoutV3.extend({
  east1: z.number(),
  passageWidth: z.number(),
  passageOffset: z.number(),
})
const layoutSchema = layoutV4
  .extend({
    glassPassageSide: z.enum(glassSides),
    glassPassageWidth: z.number(),
    glassPassageOffset: z.number(),
  })
  .refine(validLayout)
const legacyPlacement = z.object({
  offset: z.number(),
  width: z.number(),
  hingeAtEnd: z.boolean(),
  outward: z.boolean(),
})
const placement = legacyPlacement.extend({ side: z.enum(glassSides) })
const doorSchema = z.object({
  entry: placement,
  room1: placement,
  room2: placement,
  room3: placement,
})
// A hand-drawn guided walk. A point with `look` is a stop: the visitor turns
// to that heading and stays for `pause` seconds before walking on.
const waypointSchema = z
  .object({
    x: z.number().min(0).max(topWidth),
    y: z.number().min(0).max(depth),
    look: z.number().min(0).lt(360).optional(),
    pause: z.number().min(0).max(20).optional(),
  })
  .refine(inside)
export type Waypoint = z.infer<typeof waypointSchema>
export const maxWaypoints = 60
const space = z.object({
  room: z.literal('301'),
  layout: layoutSchema,
  doors: doorSchema,
  showPartitions: z.boolean(),
  furniture: furnitureSchema,
  route: z.array(waypointSchema).max(maxWaypoints).optional(),
})
export const tourSchema = space
  .extend({ format: z.literal('301-tour-v1') })
  .strict()
  .refine((p) => validDoors(p.layout, p.doors) && p.showPartitions && p.furniture.every((f) => f.visible))
  .refine((p) => new TextEncoder().encode(JSON.stringify(p)).length <= maxTourBytes)
export type TourData = z.infer<typeof tourSchema>
const projectSchema = space
  .extend({
    version: z.literal(6),
    cameras: z.array(cameraSchema).length(ids.length),
  })
  .refine((p) => validDoors(p.layout, p.doors))
export type Project = z.infer<typeof projectSchema>
export function publicTour({ room, layout, doors, furniture, route }: Project): TourData {
  return {
    format: '301-tour-v1',
    room,
    layout,
    doors,
    showPartitions: true,
    furniture: furniture.filter((f) => f.visible),
    ...(route && route.length > 1 ? { route } : {}),
  }
}
export const initial: Project = projectSchema.parse({
  version: 6,
  furniture: furnish(sketch),
  room: '301',
  layout: sketch,
  doors: defaultDoors,
  showPartitions: true,
  cameras: [
    estimate('A', 1.12, 1.08, 84),
    estimate('B', 0.95, 2.98, 112),
    estimate('C', 3.55, 2.15, 147),
    estimate('D', 2.72, 4.72, 90),
    estimate('F', 5.03, 6.43, 215),
    estimate('G', 1.12, 8.38, 43),
    estimate('H', 7.54, 5.17, 112),
    estimate('I', 11.46, 8.38, 310),
    estimate('J', 8.03, 8.38, 48),
    estimate('K', 7.52, 3.45, 73),
    estimate('L', 12.26, 0.95, 241),
    estimate('M', 11.83, 3.36, 297),
  ],
})

export function editCamera(project: Project, id: Id, patch: Partial<Camera>) {
  const cameras = project.cameras.map((c) => {
    if (id !== c.id) return c
    const changed = { ...c, ...patch }
    if ((Object.keys(patch) as (keyof Camera)[]).every((k) => changed[k] === c[k])) return c
    return { ...changed, confirmed: patch.confirmed ?? false }
  })
  return cameras.every((c, i) => c === project.cameras[i]) ? project : { ...project, cameras }
}

export function nextPending(project: Project, current: Id) {
  const start = ids.indexOf(current)
  for (let offset = 1; offset < ids.length; offset++) {
    const camera = project.cameras[(start + offset) % ids.length]
    if (!camera.confirmed) return camera.id
  }
  return current
}

export function serialize(project: Project) {
  return JSON.stringify(
    {
      ...project,
      plan: {
        source: pdf,
        unit: 'm',
        footprint,
        origin: 'north-west',
        x: 'east',
        y: 'south',
        heading: 'degrees clockwise from north',
        pitch: 'degrees up from horizontal',
        hfov: 'horizontal field of view in degrees',
        height: 'metres above floor',
        layoutEstimated: true,
        ceilingEstimate: ceiling,
      },
      cameras: project.cameras.map((c) => ({ ...c, photo: photo(c.id) })),
    },
    null,
    2,
  )
}

const legacyLayout = glassLayout.extend({ divider: z.number(), split: z.number() })
const legacyDoors = z.object({
  entry: legacyPlacement,
  room1: legacyPlacement,
  room2: legacyPlacement,
  room3: legacyPlacement,
})

function upgrade(data: Record<string, unknown>) {
  const { divider, split, ...glass } = legacyLayout.parse(data.layout)
  const old =
    data.version === 2
      ? legacyDoors.parse(data.doors)
      : { ...defaultDoors, room3: { ...defaultDoors.room3, offset: 0.11 } }
  const south3 = Math.max(split, Math.round((glass.bottom + 0.05) * 100) / 100)
  const layout = { ...glass, west2: divider, west3: glass.right, north2: south3, south3, attached: true }
  // Preserve the old glass footprint. If the previous west-facing door would
  // now open into that room, place it on the lobby-facing end of the south wall.
  const end = split - old.room3.offset
  const blocked = end > glass.top - 0.05 && end - old.room3.width < glass.bottom + 0.05
  const doors: DoorPlan = {
    entry: { ...old.entry, side: 'left' },
    room1: { ...old.room1, side: 'top' },
    room2: { ...old.room2, side: 'left' },
    room3: { ...old.room3, side: blocked ? 'bottom' : 'left', offset: blocked ? 0.05 : old.room3.offset },
  }
  return { ...data, version: 3, layout, doors }
}

function addStorage(data: Record<string, unknown>) {
  const old = layoutV3.parse(data.layout)
  const doors = doorSchema.parse(data.doors)
  const width = Math.min(sketch.west2 - sketch.east1, Math.max(0.5, old.west2 - 1.2))
  const layout = {
    ...old,
    east1: round(old.west2 - width),
    passageWidth: sketch.passageWidth,
    passageOffset: 0,
  }
  // A door already moved left of the new partition stays at its absolute X.
  // Otherwise carry the doorway onto the narrower facade, near its right edge.
  if (doors.room1.side === 'top') {
    const offset = round(doors.room1.offset - width)
    if (offset >= 0.05) doors.room1.offset = offset
  }
  return { ...data, version: 4, layout, doors }
}

function openGlassRoom(data: Record<string, unknown>) {
  const layout = fitGlassPassage(fitPassage({ ...layoutV4.parse(data.layout), ...glassPassageDefaults }))
  // The old swinging glass door is deliberately omitted. All four other
  // doors, the storage opening and camera poses are retained.
  const doors = fitDoors(layout, doorSchema.parse(data.doors))
  return { ...data, version: 5, layout, doors }
}

export function parseProject(json: string): Project {
  const data = JSON.parse(json)
  const source = data.version === 1 || data.version === 2 ? upgrade(data) : data
  const withStorage = source.version === 3 ? addStorage(source) : source
  const v5 = withStorage.version === 4 ? openGlassRoom(withStorage) : withStorage
  const project = projectSchema.parse(
    v5.version === 5 ? { ...v5, version: 6, furniture: furnish(layoutSchema.parse(v5.layout)) } : v5,
  )
  const byId = new Map(
    project.cameras.map((c, i) => {
      if (data.cameras[i].photo !== photo(c.id)) throw new Error('Photo ID mismatch')
      return [c.id, c]
    }),
  )
  if (byId.size !== ids.length) throw new Error('Duplicate camera ID')
  return { ...project, cameras: ids.map((id) => byId.get(id)!) }
}
