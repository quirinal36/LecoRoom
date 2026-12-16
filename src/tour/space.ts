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
// Where a visitor first stands: a few steps from the guide, looking at it.
export function greeting(data: TourData, guide: Point): Camera {
  const from = { x: guide.x - 1.05, y: guide.y + 2.35 }
  const heading = (Math.atan2(guide.x - from.x, from.y - guide.y) * 180) / Math.PI
  return { ...entry(data.layout, '로비'), ...from, heading: (heading + 360) % 360, pitch: -7 }
}
