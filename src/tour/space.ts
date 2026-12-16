import type { Camera, TourData } from '../mapper/project'
import { depth, type Layout, type Point } from '../mapper/room'
import type { Fixture } from '../mapper/furniture'
import { walkArea, walkClear, walkObstacles } from '../mapper/navigation'
import { item } from '../mapper/furniture'
import type { Room } from '../lib/booking'

export type Area = ReturnType<typeof walkArea>
export const areas: Area[] = ['로비', '유리방', '방 1', '방 3', '방 2', '방 2 창고']
export function roomOf(area: Area): Room | undefined {
  return area === '방 3' ? 'A' : area === '방 2' || area === '방 2 창고' ? 'B' : undefined
}
export const titleOf = (area: Area) =>
  area === '방 2 창고' ? 'B실 창고' : roomOf(area) ? roomOf(area) + '실' : area
export function contents({ layout, furniture }: TourData, area: Area) {
  return furniture.filter((f) => walkArea(layout, f) === area)
}
export function entry(l: Layout, area: Area): Camera {
  const positions: Record<Area, [number, number, number]> = {
    로비: [1.07, l.lobby - 0.94, 49],
    유리방: [l.right - 0.48, l.top + 0.52, 217],
    '방 1': [l.east1 - 0.84, depth - 0.85, 319],
    '방 3': [l.west3 + 0.82, l.south3 * 0.64, 81],
    '방 2': [l.west2 + 0.89, l.north2 + 1.81, 101],
    '방 2 창고': [(l.east1 + l.west2) / 2, depth - 0.57, 0],
  }
  const [x, y, heading] = positions[area]
  return { x, y, heading, id: 'A', height: 1.56, pitch: -12, hfov: 88, confirmed: false }
}
export function seatView(chair: Fixture): Camera {
  return {
    x: chair.x,
    y: chair.y,
    heading: chair.angle,
    id: 'A',
    height: Math.min(2.55, chair.z + chair.height * 0.5 + 0.72),
    pitch: -10,
    hfov: 86,
    confirmed: false,
  }
}
// The guide stands in the lobby beside the glass room, clear of the walls and the furniture.
export function guideSpot(data: TourData): Fixture {
  const obstacles = walkObstacles(data)
  const want = { x: data.layout.left - 0.62, y: data.layout.top + 1 }
  let spot = want
  search: for (let ring = 0; ring <= 60; ring++)
    for (let i = 0; i < 24; i++) {
      const a = (i * Math.PI) / 12
      const p = { x: want.x + Math.cos(a) * ring * 0.08, y: want.y + Math.sin(a) * ring * 0.08 }
      if (walkArea(data.layout, p) !== '로비' || !walkClear(p, obstacles, 0.24)) continue
      spot = p
      break search
    }
  return { ...item('other', '', spot.x, spot.y), width: 0.44, depth: 0.44, height: 1.66 }
}
// The front desk, in metres: how wide, how deep and how tall it stands.
export const counter = { wide: 1.6, deep: 0.56, tall: 1.06 }
type Desk = Point & { facing: number }
// The guide's place of work: where she stands, what a visitor cannot walk through, and her desk.
// The desk stands across the corner by the glass room, turned to whoever comes in; `facing` is the
// way its front looks, as an angle from plan south towards plan east.
// A lobby with no room for it gets the guide alone.
export function reception(data: TourData): { guide: Point; solid: Fixture; desk?: Desk } {
  const l = data.layout
  const desk = { x: l.left - 0.85, y: (l.top + l.bottom) / 2 - 0.15, facing: -Math.PI / 4 }
  const out = { x: Math.sin(desk.facing), y: Math.cos(desk.facing) }
  const along = (ahead: number, aside = 0) => ({
    x: desk.x + out.x * ahead + out.y * aside,
    y: desk.y + out.y * ahead - out.x * aside,
  })
  const guide = along(-0.6)
  const obstacles = walkObstacles(data)
  const free = [guide, desk, ...[-1, 0, 1].map((side) => along(0.7, (side * counter.wide) / 2))]
  if (!free.every((p) => walkArea(l, p) === '로비' && walkClear(p, obstacles))) {
    const solid = guideSpot(data)
    return { guide: { x: solid.x, y: solid.y }, solid }
  }
  // One block from the front of the desk to behind her heels.
  const solid: Fixture = {
    ...item('other', '', along(-0.26).x, along(-0.26).y, (-desk.facing * 180) / Math.PI),
    width: counter.wide,
    depth: 1.08,
    height: 1.66,
  }
  return { guide, solid, desk }
}
// Where a visitor first stands: a few steps from the guide, looking at it.
// A guide at a desk is met from in front of the desk, far enough back to take it all in.
export function greeting(data: TourData, guide: Point, desk?: Desk): Camera {
  const from = desk
    ? { x: desk.x + Math.sin(desk.facing + 0.3) * 2.45, y: desk.y + Math.cos(desk.facing + 0.3) * 2.45 }
    : { x: guide.x - 1.05, y: guide.y + 2.35 }
  const heading = (Math.atan2(guide.x - from.x, from.y - guide.y) * 180) / Math.PI
  return { ...entry(data.layout, '로비'), ...from, heading: (heading + 360) % 360, pitch: desk ? -11 : -7 }
}
