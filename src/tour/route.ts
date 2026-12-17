import type { Camera, TourData, Waypoint } from '../mapper/project'
import { clamp, depth, doorway, eastAt, round, type Point } from '../mapper/room'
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

// The corners of the automatic walk: lobby, into A, back out and into B.
function legs(data: TourData, obstacles: Obstacles) {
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
  return { start, clear, b, lobby, insideA, hall, insideB }
}

// Where the route editor starts from. The walk turns around at the far end
// of A, then stops in B facing its door.
export function defaultRoute(data: TourData, obstacles: Obstacles = walkObstacles(data)): Waypoint[] | null {
  const found = legs(data, obstacles)
  if (!found) return null
  const { lobby, insideA, hall, insideB, b } = found
  const back = insideA.slice(0, -1).reverse()
  const points: Waypoint[] = [
    ...lobby,
    ...insideA.slice(1),
    ...back,
    ...hall.slice(1),
    ...insideB.slice(1),
  ].map((p) => ({ x: round(p.x), y: round(p.y) }))
  const last = points.at(-1)!
  last.look = Math.round(bearing(last, b)) % 360
  return points
}

export function blockedSegments(points: Point[], obstacles: Obstacles) {
  const clear = (p: Point) => walkClear(p, obstacles, 0.021)
  return points.slice(1).map((p, i) => !clear(points[i]) || !clear(p) || !segment(points[i], p, clear))
}

// Signed shortest turn. An about-face goes clockwise.
function delta(from: number, to: number) {
  const d = ((to - from + 540) % 360) - 180
  return d < -179.5 ? d + 360 : d
}

// A walk through hand-placed points. Stops and near reversals split it into
// separate walks joined by a turn on the spot.
export function routeThrough(
  waypoints: Waypoint[],
  data: TourData,
  obstacles: Obstacles = walkObstacles(data),
) {
  const points: Waypoint[] = []
  for (const p of waypoints) {
    const kept = points.at(-1)
    if (kept && distance(kept, p) < 0.1) points[points.length - 1] = { ...kept, ...p, x: kept.x, y: kept.y }
    else points.push(p)
  }
  if (points.length < 2 || blockedSegments(points, obstacles).some(Boolean)) return null
  const clear = (p: Point) => walkClear(p, obstacles, 0.021)
  const source = entry(data.layout, '로비')
  const walks: (ReturnType<typeof track> & { stop: Waypoint })[] = []
  let leg: Point[] = [points[0]]
  for (let i = 1; i < points.length; i++) {
    const p = points[i],
      next = points[i + 1]
    leg.push(p)
    const sharp = next && Math.abs(delta(bearing(points[i - 1], p), bearing(p, next))) > 150
    if (!next || p.look !== undefined || sharp) {
      walks.push({ ...track(roundCorners(leg, clear), source), stop: p })
      leg = [p]
    }
  }
  const parts: { duration: number; sample: (t: number) => Camera }[] = []
  let pose = walks[0].sample(0)
  function turnTo(heading: number, pitch: number) {
    const from = pose,
      angle = delta(from.heading, heading)
    if (Math.abs(angle) < 1 && from.pitch === pitch) return
    const duration = Math.max(0.6, Math.abs(angle) / 70)
    const at = (u: number) => ({
      ...from,
      heading: (from.heading + angle * u + 360) % 360,
      pitch: from.pitch + (pitch - from.pitch) * u,
    })
    parts.push({ duration, sample: (t) => at(smooth(clamp(t / duration, 0, 1))) })
    pose = at(1)
  }
  walks.forEach((walk, i) => {
    parts.push(walk)
    pose = walk.sample(walk.duration)
    const next = walks[i + 1]
    const { look, pause = 1 } = walk.stop
    if (look !== undefined) {
      turnTo(look, -6)
      const held = pose
      if (next && pause) parts.push({ duration: pause, sample: () => held })
    }
    if (next) turnTo(next.sample(0).heading, -9)
  })
  const final = pose
  const duration = parts.reduce((sum, p) => sum + p.duration, 0)
  return {
    duration,
    sample(time: number) {
      let t = Math.max(0, time)
      for (const part of parts) {
        if (t < part.duration) return part.sample(t)
        t -= part.duration
      }
      return final
    },
  }
}

// A drawn route that no longer fits the room falls back to the automatic walk.
export function planRoute(data: TourData, obstacles: Obstacles = walkObstacles(data)) {
  return (data.route && routeThrough(data.route, data, obstacles)) || automatic(data, obstacles)
}

function automatic(data: TourData, obstacles: Obstacles) {
  const found = legs(data, obstacles)
  if (!found) return null
  const { start, clear, b, lobby, insideA, hall, insideB } = found
  const l = data.layout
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

// A turn on the spot, easing in and out.
function turning(from: Camera, heading: number, pitch: number) {
  const angle = delta(from.heading, heading)
  const duration = Math.abs(angle) < 1 && from.pitch === pitch ? 0 : Math.max(0.6, Math.abs(angle) / 70)
  const at = (u: number): Camera => ({
    ...from,
    heading: (from.heading + angle * u + 360) % 360,
    pitch: from.pitch + (pitch - from.pitch) * u,
  })
  return { duration, sample: (t: number) => at(smooth(clamp(duration ? t / duration : 1, 0, 1))) }
}

// The route, then a walk back to where it began, turning to face the way it starts,
// so that playing it again and again never jumps.
export function loopRoute(data: TourData, obstacles: Obstacles = walkObstacles(data)) {
  const route = planRoute(data, obstacles)
  if (!route) return null
  const start = route.sample(0),
    end = route.sample(route.duration)
  const clear = (p: Point) => walkClear(p, obstacles, 0.021)
  const parts: { duration: number; sample: (t: number) => Camera }[] = [route]
  let pose = end
  if (distance(end, start) >= 0.1) {
    const path = segment(end, start, clear) ? [end, start] : detour(end, start, clear, 0)
    if (!path || distance(path.at(-1)!, start) > 0.01) return route
    const back = track(roundCorners(path, clear), end)
    const turn = turning(pose, back.sample(0).heading, back.sample(0).pitch)
    parts.push(turn, back)
    pose = back.sample(back.duration)
  }
  parts.push(turning(pose, start.heading, start.pitch))
  const duration = parts.reduce((sum, p) => sum + p.duration, 0)
  return {
    duration,
    sample(time: number) {
      let t = Math.max(0, time)
      for (const part of parts) {
        if (t < part.duration) return part.sample(t)
        t -= part.duration
      }
      return start
    },
  }
}
