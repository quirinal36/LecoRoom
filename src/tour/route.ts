import type { Camera, TourData } from '../mapper/project'
import { clamp, depth, doorway, eastAt, type Point } from '../mapper/room'
import { walkArea, walkClear, walkObstacles, walkStart } from '../mapper/navigation'
import { entry, type Area } from './space'

type Obstacles = ReturnType<typeof walkObstacles>
const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y)
const mix = (a: Point, b: Point, t: number) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
const bearing = (a: Point, b: Point) => ((Math.atan2(b.x - a.x, a.y - b.y) * 180) / Math.PI + 360) % 360
const smooth = (t: number) => t * t * (3 - 2 * t)
const speed = 1.4
const ramp = 0.65

// Sweep a little wider than the walker, including between samples.
function segment(a: Point, b: Point, canStand: (p: Point) => boolean) {
  const count = Math.max(1, Math.ceil(distance(a, b) / 0.04))
  for (let i = 1; i < count; i++) if (!canStand(mix(a, b, i / count))) return false
  return true
}

// For an edited layout where a preferred aisle is blocked, search on a 10 cm
// grid in this room only. Keep both door crossings fixed.
function detour(from: Point, to: Point, canStand: (p: Point) => boolean, slack: number) {
  const queue: Point[] = [from]
  const parents = [-1]
  const seen = new Set<string>()
  const exact = canStand(to)
  let best = 0
  for (let i = 0; i < queue.length; i++) {
    const p = queue[i]
    if (distance(p, to) < distance(queue[best], to)) best = i
    if (exact && distance(p, to) < 0.2 && segment(p, to, canStand)) {
      best = queue.push(to) - 1
      parents.push(i)
      break
    }
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++) {
        const x = Math.round(p.x * 10) + dx,
          y = Math.round(p.y * 10) + dy
        const key = x + ',' + y
        if (seen.has(key)) continue
        const next = { x: x / 10, y: y / 10 }
        if (!canStand(next)) {
          seen.add(key)
          continue
        }
        if (!segment(p, next, canStand)) continue
        seen.add(key)
        parents.push(i)
        queue.push(next)
      }
  }
  if (distance(queue[best], to) > slack || best === 0) return null
  const points = [queue[best]]
  // Remove grid stair steps wherever a direct walk is still clear.
  while (best > 0) {
    let prev = parents[best]
    while (parents[prev] >= 0 && segment(queue[best], queue[parents[prev]], canStand)) prev = parents[prev]
    points.push(queue[prev])
    best = prev
  }
  return points.reverse()
}

function roundCorners(points: Point[], clear: (p: Point) => boolean) {
  const path = [points[0]]
  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i - 1],
      corner = points[i],
      next = points[i + 1]
    const a = distance(prev, corner),
      b = distance(corner, next)
    let radius = Math.min(0.75, 0.46 * a, 0.46 * b)
    let arc = [corner]
    while (radius > 0.04) {
      const start = mix(corner, prev, radius / a),
        end = mix(corner, next, radius / b)
      const curve = Array.from({ length: 25 }, (_, j) => {
        const t = j / 24
        return mix(mix(start, corner, t), mix(corner, end, t), t)
      })
      if (curve.every((p, j) => clear(p) && (!j || segment(curve[j - 1], p, clear)))) {
        arc = curve
        break
      }
      radius /= 2
    }
    path.push(...arc)
  }
  path.push(points.at(-1)!)
  return path
}

// Distance along the path drives the camera, independent of the frame rate.
// Looking slightly ahead lets the visitor see the next aisle before turning.
function track(points: Point[], source: Camera) {
  const lengths = [0]
  for (let i = 1; i < points.length; i++) lengths.push(lengths[i - 1] + distance(points[i - 1], points[i]))
  const length = lengths.at(-1)!
  const ease = Math.min(ramp, length / speed)
  const duration = length / speed + ease
  function at(d: number) {
    if (d <= 0) return points[0]
    if (d >= length) return points.at(-1)!
    const i = lengths.findIndex((x) => x > d)
    return mix(points[i - 1], points[i], (d - lengths[i - 1]) / (lengths[i] - lengths[i - 1]))
  }
  function sample(time: number): Camera {
    const t = clamp(time, 0, duration),
      left = duration - t
    const d =
      t < ease
        ? (speed * t * t) / (2 * ease)
        : left < ease
          ? length - (speed * left * left) / (2 * ease)
          : speed * (t - ease / 2)
    return { ...source, ...at(d), heading: bearing(at(d - 0.45), at(d + 0.76)), pitch: -9 }
  }
  return { duration, sample }
}

export function planRoute(data: TourData, obstacles: Obstacles = walkObstacles(data)) {
  const { layout: l, doors } = data
  const door = (id: 'entry' | 'room2' | 'room3') => {
    const d = doorway(l, doors, id)
    return { x: d.centerX, y: d.centerY }
  }
  const entrance = door('entry'),
    a = door('room3'),
    b = door('room2')
  const clear = (p: Point) => walkClear(p, obstacles, 0.021)
  const start = walkStart(
    { ...entry(l, '로비'), x: 0.8, y: Math.min(entrance.y + 0.22, l.lobby - 0.5) },
    obstacles,
  )
  if (!clear(a) || !clear(b) || walkArea(l, start) !== '로비') return null
  function leg(zone: Area, from: Point, via: Point[], to: Point, slack = 0) {
    const allowed = (p: Point) => clear(p) && (walkArea(l, p) === zone || p === from || p === to)
    const path = [from, ...via, to]
    if (path.every((p, i) => allowed(p) && (!i || segment(path[i - 1], p, allowed)))) return path
    return detour(from, to, allowed, slack)
  }
  const hallY = doors.room2.side === 'left' ? b.y : (l.lobby + l.bottom) / 2
  const outsideA = doors.room3.side === 'bottom' ? { x: a.x, y: hallY } : { x: a.x - 0.65, y: a.y }
  const lobby = leg('로비', start, [{ x: Math.max(0.65, l.left - 0.82), y: hallY }, outsideA], a)
  const yA = l.south3 * 0.67,
    yB = l.north2 + (depth - l.north2) * 0.34
  const insideA = leg(
    '방 3',
    a,
    [{ x: doors.room3.side === 'bottom' ? a.x : a.x + 0.85, y: yA }],
    { x: eastAt(yA) - 1.82, y: yA },
    1.5,
  )
  const hall = leg('로비', a, [outsideA], b)
  const insideB = leg(
    '방 2',
    b,
    doors.room2.side === 'left'
      ? [
          { x: b.x + 0.78, y: b.y },
          { x: b.x + 0.78, y: yB },
        ]
      : [{ x: b.x, y: yB }],
    { x: eastAt(yB) - 1.76, y: yB },
    1.5,
  )
  if (!lobby || !insideA || !hall || !insideB) return null
  const outbound = track(roundCorners([...lobby, ...insideA.slice(1)], clear), start)
  const inbound = track(
    roundCorners([...insideA].reverse().concat(hall.slice(1), insideB.slice(1)), clear),
    start,
  )
  const inA = outbound.sample(outbound.duration),
    inB = inbound.sample(inbound.duration)
  const facingDoor = bearing(inB, b)
  const turnA = 2.6,
    turnB = 2.65
  const leaveA = outbound.duration + turnA
  // The two openings are less than a metre apart on the original plan.
  // Ease down to half speed from A's doorway through the turn toward B.
  let exitTime = 0
  while (exitTime < inbound.duration && walkArea(l, inbound.sample(exitTime)) === '방 3') exitTime += 0.05
  const slowStart = Math.max(0, exitTime - 0.8)
  const extra = Math.min(1.4, (inbound.duration - slowStart) / 2)
  const reachB = leaveA + inbound.duration + extra
  const duration = reachB + turnB
  // Turn through the seating rows. Finish at eye level facing the actual B door.
  function turn(p: Camera, heading: number, t: number, pitch: number): Camera {
    const u = smooth(clamp(t, 0, 1))
    return {
      ...p,
      heading: (p.heading + ((heading - p.heading + 360) % 360) * u) % 360,
      pitch: p.pitch + (pitch - p.pitch) * u,
    }
  }
  return {
    duration,
    leaveA,
    reachB,
    sample(t: number) {
      if (t < outbound.duration) return outbound.sample(t)
      if (t < leaveA) return turn(inA, inbound.sample(0).heading, (t - outbound.duration) / turnA, -9)
      if (t < reachB) {
        const elapsed = t - leaveA
        return inbound.sample(elapsed - extra * smooth(clamp((elapsed - slowStart) / (3 * extra), 0, 1)))
      }
      return turn(inB, facingDoor, (t - reachB) / turnB, -6)
    },
  }
}
