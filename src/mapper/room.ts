// Plan coordinates in metres, with (0, 0) at the upper left of the PDF.
export type Point = { x: number; y: number }
export const depth = 9.3
export const topWidth = 13.6
export const bottomWidth = 12.3
export const ceiling = 2.7
export const footprint = [
  [0, 0],
  [topWidth, 0],
  [bottomWidth, depth],
  [0, depth],
]
export const columns = [0, depth].flatMap((y) => [3.9, bottomWidth].map((x) => ({ x, y })))
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
export const round = (v: number) => Math.round(v * 100) / 100
export const eastAt = (y: number) => topWidth - ((topWidth - bottomWidth) * y) / depth
export const inside = ({ x, y }: Point) => x >= 0 && y >= 0 && y <= depth && x <= eastAt(y) + 1e-8
export function constrain(point: Point) {
  const y = round(clamp(point.y, 0, depth))
  const max = Math.floor((eastAt(y) + 1e-8) * 100) / 100
  return { x: round(clamp(point.x, 0, max)), y }
}

export const glassSides = ['left', 'top', 'right', 'bottom'] as const
export type Side = (typeof glassSides)[number]
export const glassPassageDefaults = {
  glassPassageSide: 'top' as Side,
  glassPassageWidth: 0.95,
  glassPassageOffset: 0,
}

export const sketch = {
  ...glassPassageDefaults,
  east1: 4.75,
  west2: 6.5,
  passageWidth: 0.95,
  passageOffset: 0,
  west3: 5.44,
  north2: 4.32,
  south3: 4.32,
  lobby: 5.6,
  left: 2.85,
  top: 1.55,
  right: 5.44,
  bottom: 3.95,
  attached: true,
}
export type Layout = typeof sketch
export const handles = [
  'east1',
  'west2',
  'passage',
  'glassPassage',
  'west3',
  'north2',
  'south3',
  'split',
  'lobby',
  ...glassSides,
  'glass',
  'nw',
  'se',
] as const
export type Handle = (typeof handles)[number]
export const doorIds = ['entry', 'room1', 'room2', 'room3'] as const
export type DoorId = (typeof doorIds)[number]
export type Placement = { side: Side; offset: number; width: number; hingeAtEnd: boolean; outward: boolean }
export type DoorPlan = Record<DoorId, Placement>

function opening(side: Side, offset: number, width: number, hingeAtEnd = false): Placement {
  return { side, offset, width, hingeAtEnd, outward: false }
}
export const defaultDoors: DoorPlan = {
  entry: opening('left', 0.5, 1),
  room1: opening('top', 0.38, 0.95, true),
  room2: opening('left', 0.11, 0.95),
  room3: opening('bottom', 0.05, 0.95, true),
}
const jamb = 0.05
const limit = (v: number, low: number, high: number) => round(clamp(v, low, high))
const minGlass = 0.8
const vertical = (side: Side) => side === 'left' || side === 'right'

export function exposedGlassSides(l: Layout) {
  return glassSides.filter((side) => !l.attached || side !== 'right')
}

// Offset is measured from the right (or bottom) inside face. The cut extends
// past the clear opening to allow for the end posts on the remaining panels.
export function glassPassage(l: Layout) {
  const { glassPassageSide: side, glassPassageWidth: width, glassPassageOffset: offset } = l
  const upright = vertical(side)
  const low = upright ? l.top : l.left
  const high = upright ? l.bottom : l.right
  const inset = !upright && l.attached ? 0.1 : 0.05
  const end = round(high - inset - offset)
  const start = round(end - width)
  const maxOffset = round(high - inset - low - 0.05 - width)
  const mid = (start + end) / 2
  return {
    side,
    upright,
    start,
    end,
    maxOffset,
    x: upright ? l[side] : mid,
    y: upright ? mid : l[side],
    maxWidth: round(high - low - inset - 0.15),
    cutStart: offset === maxOffset ? low : round(start - 0.03),
    cutEnd: offset === 0 ? high : round(end + 0.03),
  }
}

export function fitGlassPassage(l: Layout, anchorStart = false): Layout {
  const next = { ...l }
  if (l.attached && l.glassPassageSide === 'right') next.glassPassageSide = 'top'
  next.glassPassageWidth = limit(l.glassPassageWidth, 0.5, glassPassage(next).maxWidth)
  const { maxOffset } = glassPassage(next)
  next.glassPassageOffset = anchorStart ? maxOffset : limit(l.glassPassageOffset, 0, maxOffset)
  return next
}

// The storage bay belongs to room 2. Measure the clear opening from the
// inside face of the exterior wall, so moving the lobby keeps it flush.
export function storageBay(l: Layout) {
  const { west2, east1, passageWidth, passageOffset } = l
  const column = columns.some(({ x, y }) => y === depth && Math.abs(x - west2) <= 0.4)
  const sill = west2 >= 2.7 && west2 <= 9 ? 0.07 : 0.09
  const bottom = round(depth - (column ? 0.35 : sill))
  const top = round(Math.max(l.north2, l.lobby) + 0.05)
  const end = round(bottom - passageOffset)
  const start = round(end - passageWidth)
  return {
    width: round(west2 - east1),
    start,
    end,
    maxOffset: round(bottom - top - passageWidth),
    maxWidth: round(bottom - top - 0.1),
  }
}

export function fitPassage(l: Layout): Layout {
  const passageWidth = limit(l.passageWidth, 0.5, storageBay(l).maxWidth)
  const passageOffset = limit(l.passageOffset, 0, storageBay({ ...l, passageWidth }).maxOffset)
  return { ...l, passageWidth, passageOffset }
}

export function adjust(l: Layout, handle: Handle, dx: number, dy: number): Layout {
  const next = fitPassage(adjustWall(l, handle, dx, dy))
  if (handle !== 'passage' && l.passageOffset === storageBay(l).maxOffset)
    next.passageOffset = storageBay(next).maxOffset
  return fitGlassPassage(
    next,
    handle !== 'glassPassage' && l.glassPassageOffset === glassPassage(l).maxOffset,
  )
}

function adjustWall(l: Layout, handle: Handle, dx: number, dy: number): Layout {
  const { west2, west3, north2, south3, lobby, left, top, right, bottom, attached } = l
  const upright = vertical(l.glassPassageSide)
  const width = upright ? minGlass : Math.max(minGlass, l.glassPassageWidth + (attached ? 0.25 : 0.2))
  const height = upright ? Math.max(minGlass, l.glassPassageWidth + 0.2) : minGlass
  const upperLimit = bottom + 0.05
  switch (handle) {
    case 'east1':
      return { ...l, east1: limit(l.east1 + dx, 0.7, west2 - 0.5) }
    case 'west2':
      return { ...l, west2: limit(west2 + dx, l.east1 + 0.5, bottomWidth - 1) }
    case 'passage':
      return { ...l, passageOffset: round(l.passageOffset - dy) }
    case 'glassPassage':
      return { ...l, glassPassageOffset: round(l.glassPassageOffset - (upright ? dy : dx)) }
    case 'west3': {
      const next = limit(west3 + dx, Math.max(1.2, attached ? left + width : right + 0.1), bottomWidth - 1)
      return { ...l, west3: next, right: attached ? next : right }
    }
    case 'north2':
      return { ...l, north2: limit(north2 + dy, south3, depth - 1) }
    case 'south3':
      return { ...l, south3: limit(south3 + dy, Math.max(1.2, upperLimit), Math.min(north2, lobby)) }
    case 'split': {
      const delta = limit(
        dy,
        Math.max(1.2, upperLimit) - south3,
        Math.min(lobby - south3, depth - 1 - north2),
      )
      return { ...l, north2: round(north2 + delta), south3: round(south3 + delta) }
    }
    case 'lobby':
      return { ...l, lobby: limit(lobby + dy, south3, depth - 1) }
    case 'left':
    case 'top':
    case 'nw':
      return {
        ...l,
        left: handle === 'top' ? left : limit(left + dx, 0.1, right - width),
        top: handle === 'left' ? top : limit(top + dy, 0.1, bottom - height),
      }
    case 'right':
    case 'bottom':
    case 'se': {
      const next =
        handle === 'bottom'
          ? l
          : attached
            ? adjustWall(l, 'west3', dx, 0)
            : { ...l, right: limit(right + dx, left + width, west3 - 0.1) }
      return {
        ...next,
        bottom: handle === 'right' ? bottom : limit(bottom + dy, top + height, south3 - 0.05),
      }
    }
    case 'glass': {
      const x = attached ? 0 : limit(dx, 0.1 - left, west3 - 0.1 - right)
      const y = limit(dy, 0.1 - top, south3 - 0.05 - bottom)
      return {
        ...l,
        left: round(left + x),
        top: round(top + y),
        right: round(right + x),
        bottom: round(bottom + y),
      }
    }
  }
}
export function validLayout(l: Layout) {
  const { west2, west3, north2, south3, lobby, left, top, right, bottom, attached } = l
  const bay = storageBay(l)
  const gap = glassPassage(l)
  const atLeast = (n: number, min: number) => n + 1e-8 >= min
  return (
    Object.values(l).every((v) => typeof v !== 'number' || round(v) === v) &&
    exposedGlassSides(l).includes(l.glassPassageSide) &&
    l.glassPassageWidth >= 0.5 &&
    l.glassPassageWidth <= gap.maxWidth &&
    l.glassPassageOffset >= 0 &&
    l.glassPassageOffset <= gap.maxOffset &&
    l.east1 >= 0.7 &&
    bay.width >= 0.5 &&
    l.passageWidth >= 0.5 &&
    l.passageWidth <= bay.maxWidth &&
    l.passageOffset >= 0 &&
    l.passageOffset <= bay.maxOffset &&
    west3 >= 1.2 &&
    Math.max(west2, west3) <= bottomWidth - 1 &&
    south3 >= 1.2 &&
    south3 <= Math.min(north2, lobby) &&
    Math.max(north2, lobby) <= depth - 1 &&
    left >= 0.1 &&
    top >= 0.1 &&
    atLeast(right - left, minGlass) &&
    atLeast(bottom - top, minGlass) &&
    atLeast(south3 - bottom, 0.05) &&
    (attached ? right === west3 : atLeast(west3 - right, 0.1))
  )
}

type Material = 'wall' | 'glass' | 'window' | 'partition'
export type Segment = { kind: Material; x: number; y: number; x2: number; y2: number; handle?: Handle }
export const thickness = { wall: 0.18, window: 0.12, partition: 0.105, glass: 0.075 }
// Keep the footprint of the rendered wall and the walkable boundary aligned.
export function wallSpan({ x, y, x2, y2, kind, handle }: Segment) {
  const trim = kind === 'partition' || kind === 'wall' ? thickness[kind] * 0.8 : 0.025
  const length = Math.hypot(x2 - x, y2 - y)
  const angle = Math.atan2(y2 - y, x2 - x)
  return { length, angle, trim, flush: handle === 'west2' }
}
type Run = { axis: 'x' | 'y'; fixed: number; low: number; high: number; fromEnd?: boolean }
export function sidesFor(l: Layout, id: DoorId): readonly Side[] {
  switch (id) {
    case 'entry':
      return ['left']
    case 'room1':
      return ['top', 'right']
    case 'room2':
      return round(l.lobby - l.north2) >= 0.6 ? ['left', 'top'] : ['top']
    case 'room3':
      return ['left', 'bottom']
  }
}

// Coordinates on each wall increase towards the right or bottom of the drawing.
export function doorRun(l: Layout, id: DoorId, side: Side): Run {
  switch (id) {
    case 'entry':
      return { axis: 'y', fixed: 0, low: 0, high: l.lobby }
    case 'room1':
      return side === 'right'
        ? { axis: 'y', fixed: l.east1, low: l.lobby, high: depth }
        : { axis: 'x', fixed: l.lobby, low: 0, high: l.east1, fromEnd: true }
    case 'room2':
      return side === 'top'
        ? { axis: 'x', fixed: l.north2, low: l.west2, high: eastAt(l.north2) }
        : { axis: 'y', fixed: l.west2, low: l.north2, high: Math.max(l.north2, l.lobby) }
    case 'room3':
      return side === 'bottom'
        ? { axis: 'x', fixed: l.south3, low: l.west3, high: eastAt(l.south3) }
        : { axis: 'y', fixed: l.west3, low: 0, high: l.south3, fromEnd: true }
  }
}
export function doorway(l: Layout, doors: DoorPlan, id: DoorId) {
  const { side, offset, width: size, hingeAtEnd, outward } = doors[id]
  const { axis, fixed, low, high, fromEnd } = doorRun(l, id, side)
  const pos = round(fromEnd ? high - offset - size : low + offset)
  const hinge = round(pos + (hingeAtEnd ? size : 0)),
    axisX = axis === 'x'
  const angle = axisX ? (hingeAtEnd ? 180 : 0) : hingeAtEnd ? -90 : 90
  const normal = side === 'bottom' || side === 'right' ? -1 : 1
  const sweep = normal * (outward ? -1 : 1) * (hingeAtEnd ? -1 : 1) * (axisX ? 1 : -1)
  return {
    id,
    axis,
    fromEnd,
    pos,
    size,
    angle,
    sweep,
    openAngle: ((angle + sweep * 90) * Math.PI) / 180,
    fixed,
    x: axisX ? hinge : fixed,
    y: axisX ? fixed : hinge,
    centerX: axisX ? pos + size / 2 : fixed,
    centerY: axisX ? fixed : pos + size / 2,
  }
}
export type Door = ReturnType<typeof doorway>
type Span = [number, number]
function subtract(spans: Span[], start: number, end: number): Span[] {
  const next: Span[] = []
  for (const [a, b] of spans) {
    if (start > a) next.push([a, Math.min(start, b)])
    if (end < b) next.push([Math.max(end, a), b])
  }
  return next
}

// Split runs at T junctions and at occupied portions of a shared wall.
// A door may slide to the next clear span but cannot straddle a corner.
function slots(l: Layout, id: DoorId, side: Side, occupied: Door[]) {
  const { axis, fixed, low, high } = doorRun(l, id, side)
  let spans: Span[] = [[low, high]]
  if (id === 'room3' && side === 'left' && l.attached) spans = subtract(spans, l.top, l.bottom)
  if (id === 'room3' && side === 'bottom' && l.south3 === l.lobby) spans = subtract(spans, l.east1, l.west2)
  if (axis === 'x' && l.south3 === l.north2 && fixed === l.north2 && (id === 'room2' || id === 'room3')) {
    const corner = Math.max(l.west2, l.west3)
    spans = subtract(spans, corner, corner)
  }
  for (const d of occupied)
    if (d.axis === axis && d.fixed === fixed) spans = subtract(spans, d.pos, d.pos + d.size)
  return spans
}
function fitPlacement(l: Layout, id: DoorId, spec: Placement, occupied: Door[]) {
  const sides = sidesFor(l, id)
  const order = [spec.side, ...sides.filter((s) => s !== spec.side)].filter((s) => sides.includes(s))
  for (const side of order) {
    const { low, high, fromEnd } = doorRun(l, id, side)
    let best: Placement | undefined
    for (const [a, b] of slots(l, id, side, occupied)) {
      const max = Math.floor((b - a - 2 * jamb + 1e-8) * 100) / 100
      if (max < 0.5) continue
      const width = limit(spec.width, 0.5, Math.min(2, max))
      const preferred = fromEnd ? high - spec.offset - width : low + spec.offset
      const pos = limit(preferred, a + jamb, b - width - jamb)
      const offset = round(fromEnd ? high - pos - width : pos - low)
      // Keep full width first, then choose the nearest available position.
      if (
        !best ||
        width > best.width ||
        (width === best.width && Math.abs(offset - spec.offset) < Math.abs(best.offset - spec.offset))
      )
        best = { ...spec, side, width, offset }
    }
    if (best) return best
  }
}

export function fitDoors(l: Layout, settings: DoorPlan, editing?: DoorId): DoorPlan {
  const result = { ...settings }
  const occupied: Door[] = []
  const order = editing ? [...doorIds.filter((id) => id !== editing), editing] : doorIds
  for (const id of order) {
    const next = fitPlacement(l, id, settings[id], occupied)
    if (next) result[id] = next
    occupied.push(doorway(l, result, id))
  }
  return result
}
export function validDoors(l: Layout, doors: DoorPlan) {
  const fitted = fitDoors(l, doors)
  return doorIds.every((id) => {
    const spec = doors[id],
      next = fitted[id]
    return (
      spec.width >= 0.5 &&
      spec.width <= 2 &&
      spec.offset >= jamb &&
      sidesFor(l, id).includes(spec.side) &&
      next.side === spec.side &&
      spec.width === next.width &&
      spec.offset === next.offset
    )
  })
}

// Build a single physical wall for coincident room boundaries. All views use
// these exact segments, including holes cut for doors on either adjoining room.
export function structure(l: Layout, show: boolean, settings = defaultDoors) {
  const walls: Segment[] = []
  const doors = (show ? doorIds : (['entry'] as const)).map((id) => doorway(l, settings, id))
  const line = (kind: Material, axis: 'x' | 'y', fixed: number, lo: number, hi: number, handle?: Handle) => {
    let spans: Span[] = [[lo, hi]]
    for (const d of doors)
      if (d.axis === axis && d.fixed === fixed) spans = subtract(spans, d.pos, round(d.pos + d.size))
    for (const [a, b] of spans)
      if (b - a > 1e-6) {
        walls.push(
          axis === 'x'
            ? { kind, x: a, y: fixed, x2: b, y2: fixed, handle }
            : { kind, x: fixed, y: a, x2: fixed, y2: b, handle },
        )
      }
  }
  line('wall', 'x', 0, 0, topWidth)
  line('wall', 'y', 0, 0, depth)
  line('wall', 'x', depth, 0, 2.7)
  line('window', 'x', depth, 2.7, 9)
  line('wall', 'x', depth, 9, bottomWidth)
  walls.push({ kind: 'window', x: topWidth, y: 0, x2: bottomWidth, y2: depth })
  if (show) {
    const { east1, west2, west3, north2, south3, lobby, left, right, top, bottom } = l
    const bay = storageBay(l)
    line('partition', 'y', west3, 0, south3, 'west3')
    line('partition', 'y', east1, lobby, depth, 'east1')
    // A full-height, doorless opening. Both the plan and the 3D scene use
    // the two remaining pieces of this partition, including flush ends.
    const upperEnd = l.passageOffset === bay.maxOffset ? Math.max(lobby, north2) : bay.start
    line('partition', 'y', west2, Math.min(lobby, north2), upperEnd, 'west2')
    if (l.passageOffset > 0) line('partition', 'y', west2, bay.end, depth, 'west2')
    if (south3 === north2) {
      if (west2 !== west3)
        line(
          'partition',
          'x',
          south3,
          Math.min(west2, west3),
          Math.max(west2, west3),
          west2 < west3 ? 'north2' : 'south3',
        )
      line('partition', 'x', south3, Math.max(west2, west3), eastAt(south3), 'split')
    } else {
      line('partition', 'x', south3, west3, eastAt(south3), 'south3')
      line('partition', 'x', north2, west2, eastAt(north2), 'north2')
    }
    const solidFrom = settings.room1.side === 'top' ? doors.find((d) => d.id === 'room1')!.pos : east1
    line('glass', 'x', lobby, 0, solidFrom, 'lobby')
    line('partition', 'x', lobby, solidFrom, west2, 'lobby')
    const gap = glassPassage(l)
    for (const side of exposedGlassSides(l)) {
      const axis = vertical(side) ? 'y' : 'x'
      const lo = axis === 'y' ? top : left
      const hi = axis === 'y' ? bottom : right
      if (side === gap.side) {
        line('glass', axis, l[side], lo, gap.cutStart, side)
        line('glass', axis, l[side], gap.cutEnd, hi, side)
      } else line('glass', axis, l[side], lo, hi, side)
    }
  }
  return { walls, doors }
}
