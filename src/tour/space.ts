import type { Camera, TourData } from '../mapper/project'
import { depth, type Layout } from '../mapper/room'
import type { Fixture } from '../mapper/furniture'
import { walkArea } from '../mapper/navigation'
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
