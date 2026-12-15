import type { Project } from './project'
import {
  adjust,
  doorIds,
  doorRun,
  doorway,
  fitDoors,
  fitPassage,
  fitGlassPassage,
  glassPassage,
  storageBay,
  round,
  clamp,
  sidesFor,
  validDoors,
  validLayout,
  type DoorId,
  type Handle,
  type DoorPlan,
  type Layout,
} from './room'

export type Target = Handle | DoorId
export const names: Record<Target, string> = {
  east1: '방 1 오른쪽 가벽',
  west2: '방 2 왼쪽 가벽',
  passage: '창고 통로',
  glassPassage: '유리방 통로',
  west3: '방 3 왼쪽 가벽',
  north2: '방 2 위쪽 가벽',
  south3: '방 3 아래쪽 가벽',
  split: '두 가로벽 함께 이동',
  lobby: '로비 · 방 1 경계',
  glass: '유리방 전체',
  left: '유리방 왼쪽 벽',
  right: '유리방 오른쪽 벽',
  top: '유리방 위쪽 벽',
  bottom: '유리방 아래쪽 벽',
  nw: '유리방 왼쪽 위 모서리',
  se: '유리방 오른쪽 아래 모서리',
  entry: '주 출입문',
  room1: '방 1 문',
  room2: '방 2 문',
  room3: '방 3 문',
}
export const isDoor = (target: Target): target is DoorId => doorIds.some((id) => id === target)
export type Position = Partial<{ x: number; y: number }>
export function position({ layout: l, doors }: Project, target: Target): Position {
  if (isDoor(target)) {
    const door = doorway(l, doors, target)
    return { [door.axis]: door.pos }
  }
  switch (target) {
    case 'glass':
      return l.attached ? { y: l.top } : { x: l.left, y: l.top }
    case 'nw':
      return { x: l.left, y: l.top }
    case 'se':
      return { x: l.right, y: l.bottom }
    case 'split':
      return { y: l.south3 }
    case 'passage':
      return { y: storageBay(l).start }
    case 'glassPassage': {
      const gap = glassPassage(l)
      return gap.upright ? { y: gap.start } : { x: gap.start }
    }
    case 'east1':
    case 'west2':
    case 'west3':
    case 'left':
    case 'right':
      return { x: l[target] }
    default:
      return { y: l[target] }
  }
}

export function resizePassage(project: Project, passageWidth: number) {
  const { layout } = project
  const bay = storageBay(layout)
  const anchoredTop = layout.passageOffset === bay.maxOffset
  const next = fitPassage({ ...layout, passageWidth })
  if (anchoredTop) next.passageOffset = storageBay(next).maxOffset
  return changeLayout(project, next)
}

export function updateGlassPassage(
  project: Project,
  patch: Partial<Pick<Layout, 'glassPassageSide' | 'glassPassageWidth'>>,
) {
  const { layout } = project
  const anchored = layout.glassPassageOffset === glassPassage(layout).maxOffset
  return changeLayout(project, fitGlassPassage({ ...layout, ...patch }, anchored))
}

export function updateDoor<K extends DoorId>(project: Project, id: K, patch: Partial<DoorPlan[K]>) {
  const { layout, doors } = project
  const updated = { ...doors, [id]: { ...doors[id], ...patch } }
  const next = fitDoors(layout, updated, id)
  const unchanged = (Object.keys(patch) as (keyof DoorPlan[K])[]).every(
    (key) => next[id][key] === doors[id][key],
  )
  return unchanged || !validDoors(layout, next) ? project : { ...project, doors: next }
}

export function changeLayout(project: Project, layout: Layout) {
  if ((Object.keys(layout) as (keyof Layout)[]).every((k) => layout[k] === project.layout[k])) return project
  const doors = fitDoors(layout, project.doors)
  return validLayout(layout) && validDoors(layout, doors) ? { ...project, layout, doors } : project
}

export function dockGlass(project: Project, attached: boolean) {
  const l = project.layout
  if (l.attached === attached) return project
  const anchored = l.glassPassageOffset === glassPassage(l).maxOffset
  const move = (patch: Partial<Layout>) =>
    changeLayout(project, fitGlassPassage({ ...l, ...patch, attached }, anchored))
  if (attached) return move({ right: l.west3 })
  // Leave the partition in place and slide the glass room away from it.
  const gap = round(Math.min(0.35, l.left - 0.1))
  if (gap < 0.1 && l.right - l.left + gap < 0.9) {
    return move({ west3: round(l.west3 + 0.1) })
  }
  return move({
    left: round(l.left - gap),
    right: round(l.right - Math.max(0.1, gap)),
  })
}

// A pointer drag may round an interior corner. Keyboard and numeric edits
// stay on the selected wall, even if the door is right beside the corner.
export function dragDoor(project: Project, id: DoorId, dx: number, dy: number, tolerance: number) {
  const { layout, doors } = project
  const origin = doorway(layout, doors, id)
  const x = origin.centerX + dx,
    y = origin.centerY + dy
  const spec = doors[id]
  let distance = Math.min(tolerance, Math.abs(origin.axis === 'x' ? dy : dx) - 0.12)
  let patch: Partial<DoorPlan[DoorId]> | undefined
  for (const side of sidesFor(layout, id)) {
    if (side === spec.side) continue
    const { axis, low, high, fixed, fromEnd } = doorRun(layout, id, side)
    const along = axis === 'x' ? x : y
    const dist = Math.hypot((axis === 'x' ? y : x) - fixed, along - clamp(along, low, high))
    if (dist >= distance) continue
    distance = dist
    patch = { side, offset: round((fromEnd ? high - along : along - low) - spec.width / 2) }
  }
  return patch ? updateDoor(project, id, patch) : translate(project, id, dx, dy)
}

export function translate(project: Project, target: Target, dx: number, dy: number) {
  const { layout, doors } = project
  if (isDoor(target)) {
    const door = doorway(layout, doors, target)
    const delta = door.axis === 'x' ? dx : dy
    return updateDoor(project, target, {
      offset: round(doors[target].offset + (door.fromEnd ? -delta : delta)),
    })
  }
  const next = adjust(layout, target, dx, dy)
  return changeLayout(project, next)
}

export type EditMode = {
  target: Target
  choose: (key: Target) => void
  step: number
  setStep: (centimeters: number) => void
}
