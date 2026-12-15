import type { Camera, Project } from './project'
import { clamp, columns, inside, structure, thickness, wallSpan, type Layout, type Point } from './room'

export type Motion = 'forward' | 'back' | 'left' | 'right' | 'strafeLeft' | 'strafeRight' | 'fast'
export const walkKeys: Record<string, Motion> = {
  ArrowUp: 'forward',
  ArrowDown: 'back',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  KeyW: 'forward',
  KeyS: 'back',
  KeyA: 'strafeLeft',
  KeyD: 'strafeRight',
  ShiftLeft: 'fast',
  ShiftRight: 'fast',
}
const radius = 0.16
const radians = Math.PI / 180

// A horizontal slice through the model at walking height. Rectangles use
// local axes, including the sloping exterior and the open door leaves.
function box(x: number, y: number, length: number, width: number, angle = 0) {
  return { x, y, half: length / 2, across: width / 2, c: Math.cos(angle), s: Math.sin(angle) }
}
type Obstacle = ReturnType<typeof box>
export function walkObstacles({
  layout,
  doors: settings,
  showPartitions,
  furniture,
}: Omit<Project, 'cameras' | 'version'>) {
  const { walls, doors } = structure(layout, showPartitions, settings)
  const obstacles = walls.map((segment) => {
    const { x, y, x2, y2, kind } = segment
    const { length, angle, trim, flush } = wallSpan(segment)
    return box((x + x2) / 2, (y + y2) / 2, flush ? length : length + trim, thickness[kind] + trim, angle)
  })
  for (const { x, y } of columns) obstacles.push(box(x, y, 0.7, 0.7))
  for (const { id, x, y, angle, openAngle: open, size } of doors) {
    const closed = angle * radians
    const dx = Math.cos(closed) * size,
      dy = Math.sin(closed) * size
    for (const t of [0, 1]) obstacles.push(box(x + dx * t, y + dy * t, 0.09, 0.135, closed))
    obstacles.push(box(x + (Math.cos(open) * size) / 2, y + (Math.sin(open) * size) / 2, size, 0.045, open))
    // The building corridor is outside the model.
    if (id === 'entry') obstacles.push(box(x + dx / 2, y + dy / 2, size, 0.03, closed))
  }
  for (const f of furniture) {
    if (f.z < 1.75) obstacles.push(box(f.x, f.y, f.width, f.depth, f.angle * radians))
  }
  return obstacles
}

// Resolve only the normal component of a collision, allowing wall sliding.
function contact(p: Point, b: Obstacle, clearance = radius) {
  const x = (p.x - b.x) * b.c + (p.y - b.y) * b.s
  const y = (p.y - b.y) * b.c - (p.x - b.x) * b.s
  const dx = x - clamp(x, -b.half, b.half),
    dy = y - clamp(y, -b.across, b.across)
  const d2 = dx * dx + dy * dy
  if (d2 >= clearance * clearance - 1e-10) return
  const scale = clearance / Math.sqrt(d2 || 1) - 1
  return { x: (dx * b.c - dy * b.s) * scale, y: (dx * b.s + dy * b.c) * scale }
}

export function walkClear(p: Point, obstacles: Obstacle[], margin = 0) {
  return inside(p) && !obstacles.some((b) => contact(p, b, radius + margin))
}

// A confirmed camera can sit in a wall after a floor-plan edit. Find the
// nearest usable start for the visitor without changing the camera record.
export function walkStart(camera: Camera, obstacles: Obstacle[]): Camera {
  if (walkClear(camera, obstacles)) return { ...camera }
  for (let ring = 1; ring <= 100; ring++) {
    const distance = ring * 0.04
    for (let i = 0; i < 64; i++) {
      const a = (i * Math.PI) / 32
      const point = { x: camera.x + Math.cos(a) * distance, y: camera.y + Math.sin(a) * distance }
      if (walkClear(point, obstacles)) return { ...camera, ...point }
    }
  }
  return { ...camera }
}

export function lookAround(camera: Camera, yaw: number, pitch: number): Camera {
  return {
    ...camera,
    heading: (((camera.heading + yaw) % 360) + 360) % 360,
    pitch: clamp(camera.pitch + pitch, -85, 85),
  }
}

export function walkStep(camera: Camera, obstacles: Obstacle[], keys: ReadonlySet<Motion>, seconds: number) {
  const axis = (plus: Motion, minus: Motion) => Number(keys.has(plus)) - Number(keys.has(minus))
  const forward = axis('forward', 'back'),
    side = axis('strafeRight', 'strafeLeft')
  const turn = axis('right', 'left') * 95 * seconds
  const next = lookAround(camera, turn, 0)
  if (!forward && !side) return turn ? next : camera
  const heading = (camera.heading + turn / 2) * radians
  const distance = seconds * (keys.has('fast') ? 2.9 : 1.65)
  // Never step across a wall in a single frame, even on a slow GPU.
  const count = Math.max(1, Math.ceil(distance / 0.05))
  const stride = distance / (count * Math.hypot(forward, side))
  const dx = (Math.sin(heading) * forward + Math.cos(heading) * side) * stride
  const dy = (-Math.cos(heading) * forward + Math.sin(heading) * side) * stride
  for (let i = 0; i < count; i++) {
    const p = { x: next.x + dx, y: next.y + dy }
    for (let pass = 0; pass < 4; pass++) {
      let hit = false
      for (const b of obstacles) {
        const push = contact(p, b)
        if (!push) continue
        hit = true
        p.x += push.x
        p.y += push.y
      }
      if (!hit) break
    }
    if (!walkClear(p, obstacles)) break
    next.x = p.x
    next.y = p.y
  }
  return !turn && Math.hypot(next.x - camera.x, next.y - camera.y) < 1e-8 ? camera : next
}

export function walkArea(l: Layout, { x, y }: Point) {
  if (x >= l.left && x <= l.right && y >= l.top && y <= l.bottom) return '유리방'
  if (y >= l.lobby && x < l.west2) return x < l.east1 ? '방 1' : '방 2 창고'
  if (x >= l.west2 && y >= l.north2) return '방 2'
  if (x >= l.west3 && y <= l.south3) return '방 3'
  return '로비'
}
