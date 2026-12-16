import type { Camera, TourData } from '../mapper/project'
import { depth, type Layout, type Point } from '../mapper/room'
import { walkArea, walkClear, walkObstacles } from '../mapper/navigation'
import { fits, item, rotate, type Fixture } from '../mapper/furniture'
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
// How far behind the concierge desk the guide stands.
export const staffGap = 0.32
// A point so far in front of a desk's middle, and so far to the side.
function before(desk: Fixture, ahead: number, aside = 0): Point {
  const p = rotate(aside, ahead, desk.angle)
  return { x: desk.x + p.x, y: desk.y + p.y }
}
export const staffSpot = (desk: Fixture) => before(desk, -desk.depth / 2 - staffGap)
export const staffFits = (data: Omit<TourData, 'format'>, desk: Fixture) =>
  walkClear(staffSpot(desk), walkObstacles(data))

// A floor plan with the concierge desk in. A desk placed in the furniture editor stays exactly where it
// is. Without one, it takes the place of the lobby's bench or table nearest the glass room, which is
// cleared away, or else stands across the corner by the glass room. Nothing when there is no room.
export function placeDesk<P extends Omit<TourData, 'format'>>(
  plan: P,
): { plan: P; desk: Fixture } | undefined {
  const own = plan.furniture.find((f) => f.kind === 'counter')
  if (own) return { plan, desk: own }
  const l = plan.layout
  const old = plan.furniture
    .filter((f) => (f.kind === 'bench' || f.kind === 'table') && !f.group && walkArea(l, f) === '로비')
    .sort((a, b) => Math.hypot(a.x - l.left, a.y - l.top) - Math.hypot(b.x - l.left, b.y - l.top))[0]
  const desk = (x: number, y: number, angle: number) => item('counter', 'concierge', x, y, angle)
  const places: [Fixture[], Fixture][] = []
  // The guide stands where the old piece stood, its front or else its back to the room.
  if (old)
    for (const angle of [old.angle, (old.angle + 180) % 360]) {
      const p = rotate(0, 0.6, angle)
      places.push([plan.furniture.filter((f) => f !== old), desk(old.x + p.x, old.y + p.y, angle)])
    }
  places.push([plan.furniture, desk(l.left - 0.85, (l.top + l.bottom) / 2 - 0.15, 45)])
  for (const [furniture, desk] of places) {
    const obstacles = walkObstacles({ ...plan, furniture })
    const free = [staffSpot(desk), desk, ...[-1, 0, 1].map((s) => before(desk, 0.7, (s * desk.width) / 2))]
    if (fits(desk) && free.every((p) => walkArea(l, p) === '로비' && walkClear(p, obstacles)))
      return { plan: { ...plan, furniture: [...furniture, desk] }, desk }
  }
}
// The guide's place of work: where she stands, what a visitor cannot walk through, her desk, and the
// floor plan as it is with the desk in. A lobby with no room for a desk gets the guide alone.
export function reception(data: TourData): { guide: Point; solid: Fixture; desk?: Fixture; data: TourData } {
  const placed = placeDesk(data)
  if (!placed) {
    const solid = guideSpot(data)
    return { guide: { x: solid.x, y: solid.y }, solid, data }
  }
  const { desk, plan } = placed
  // One block from the front of the desk to behind her heels.
  const behind = staffGap + 0.2
  const solid = { ...desk, ...before(desk, -behind / 2), depth: desk.depth + behind, height: 1.66 }
  return { guide: staffSpot(desk), solid, desk, data: plan }
}
// Where a visitor first stands: a few steps from the guide, looking at it.
// A guide at a desk is met from in front of the desk, far enough back to take it all in,
// or as far as the walls and the furniture there allow.
export function greeting(data: TourData, guide: Point, desk?: Fixture): Camera {
  let from = { x: guide.x - 1.05, y: guide.y + 2.35 }
  if (desk) {
    const obstacles = walkObstacles(data)
    const views = [2.45, 2.1, 1.8, 1.5, 1.2, 0.9].flatMap((far) =>
      [0.3, -0.3, 0].map((turn) => before(desk, Math.cos(turn) * far, Math.sin(turn) * far)),
    )
    from =
      views.find(
        (p) => walkArea(data.layout, p) === walkArea(data.layout, desk) && walkClear(p, obstacles),
      ) ?? views[0]
  }
  const heading = (Math.atan2(guide.x - from.x, from.y - guide.y) * 180) / Math.PI
  return { ...entry(data.layout, '로비'), ...from, heading: (heading + 360) % 360, pitch: desk ? -11 : -7 }
}
