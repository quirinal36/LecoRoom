import assert from 'node:assert/strict'
import test from 'node:test'
import {
  constrain,
  depth,
  eastAt,
  handles,
  inside,
  sketch,
  storageBay,
  glassPassage,
  exposedGlassSides,
  round,
  structure,
  validLayout,
  doorIds,
  doorway,
  validDoors,
  glassSides,
  sidesFor,
} from '../src/mapper/room'
import { editCamera, ids, initial, nextPending, parseProject, serialize } from '../src/mapper/project'
import {
  position,
  translate,
  updateDoor,
  dockGlass,
  dragDoor,
  resizePassage,
  updateGlassPassage,
} from '../src/mapper/architecture'

test('301 has twelve distinct, tentative camera-to-photo pairs, including F directly after D', () => {
  assert.equal(ids.join(''), 'ABCDFGHIJKLM')
  const file = JSON.parse(serialize(initial))
  assert.deepEqual(
    file.cameras.map((c: { photo: string }) => c.photo),
    ids.map((id) => id + '.jpg'),
  )
  assert.ok(initial.cameras.every((c) => !c.confirmed && inside(c)))
  file.cameras.reverse()
  assert.deepEqual(parseProject(JSON.stringify(file)), initial)
})

test('every snapped position along the sloping curtain wall can be saved and opened again', () => {
  assert.equal(eastAt(0), 13.6)
  assert.equal(eastAt(depth), 12.3)
  for (let cm = -5; cm <= 935; cm++) {
    const edge = constrain({ x: 15, y: cm / 100 })
    assert.ok(inside(edge))
    assert.ok(eastAt(edge.y) - edge.x < 0.01001)
  }
  assert.deepEqual(constrain({ x: -4, y: -2 }), { x: 0, y: 0 })
  const project = editCamera(initial, 'M', constrain({ x: 14, y: 10 }))
  assert.deepEqual(parseProject(serialize(project)), project)
})

test('confirmation is explicit, advances to the next draft, and is cleared only by a real edit', () => {
  let project = editCamera(initial, 'A', { confirmed: true })
  assert.equal(nextPending(project, 'M'), 'B')
  assert.equal(editCamera(project, 'A', { x: project.cameras[0].x }), project)
  for (const id of ids.slice(1)) project = editCamera(project, id, { confirmed: true })
  assert.equal(nextPending(project, 'F'), 'F')
  const edited = editCamera(project, 'D', { hfov: 84 })
  assert.equal(nextPending(edited, 'F'), 'D')
  assert.equal(edited.cameras.filter((c) => c.confirmed).length, 11)
  assert.equal(project.cameras[3].confirmed, true)
})

test('partition handles stay valid even at the limits and preserve the exterior', () => {
  let project = initial
  const shell = structure(sketch, false)
  assert.equal(shell.doors.length, 1)
  for (const delta of [-20, 20, -0.68, 1.24, 6, -7]) {
    for (const handle of handles) {
      project = translate(project, handle, delta, -delta)
      const { layout, doors } = project
      assert.ok(validLayout(layout))
      assert.deepEqual(structure(layout, false), shell)
      assert.equal(structure(layout, true, doors).doors.length, 4)
      assert.deepEqual(parseProject(serialize(project)).layout, layout)
    }
  }
})

test('imports reject different rooms, mismatched files, incomplete lists and invalid poses', () => {
  const source = JSON.parse(serialize(initial))
  const cameras = source.cameras
  const replaceFirst = (patch: object) => [{ ...cameras[0], ...patch }, ...cameras.slice(1)]
  for (const patch of [
    { version: 7 },
    { layout: { ...source.layout, east1: source.layout.west2 } },
    { layout: { ...source.layout, passageWidth: 0 } },
    { layout: { ...source.layout, passageOffset: -0.1 } },
    { layout: { ...source.layout, passageOffset: 3 } },
    { layout: { ...source.layout, right: 4 } },
    { layout: { ...source.layout, north2: 2 } },
    { doors: undefined },
    { doors: { ...source.doors, entry: { ...source.doors.entry, offset: -1 } } },
    { doors: { ...source.doors, room2: { ...source.doors.room2, width: 2 } } },
    { layout: { ...source.layout, glassPassageSide: 'outside' } },
    { layout: { ...source.layout, glassPassageSide: 'right' } },
    { layout: { ...source.layout, glassPassageWidth: 0 } },
    { layout: { ...source.layout, glassPassageOffset: 2.3 } },
    { doors: { ...source.doors, room1: { ...source.doors.room1, side: 'outside' } } },
    { room: '302' },
    { cameras: cameras.slice(1) },
    { cameras: [cameras[1], ...cameras.slice(1)] },
    { cameras: replaceFirst({ photo: 'B.jpg' }) },
    { cameras: replaceFirst({ x: 13.5, y: 8 }) },
    { cameras: replaceFirst({ pitch: 120 }) },
    { cameras: replaceFirst({ heading: -1 }) },
    { cameras: replaceFirst({ height: '1.5' }) },
    { layout: { ...source.layout, left: 7 } },
  ])
    assert.throws(() => parseProject(JSON.stringify({ ...source, ...patch })))
})

test('v1 and v2 attach the existing glass footprint and keep all camera data', () => {
  const old = JSON.parse(serialize(initial))
  old.version = 1
  old.layout = { divider: 6.5, split: 4.32, lobby: 5.6, left: 2.85, top: 1.55, right: 5.44, bottom: 3.95 }
  delete old.doors
  old.cameras.forEach((c: { confirmed: boolean }) => (c.confirmed = true))
  const p = parseProject(JSON.stringify(old))
  assert.equal(p.version, 6)
  assert.deepEqual(p.layout, sketch)
  assert.deepEqual(JSON.parse(serialize(p)).cameras, old.cameras)
  assert.deepEqual(
    structure(p.layout, true, p.doors).doors.map(({ x, y, angle, size, sweep }) => [
      x,
      y,
      angle,
      size,
      sweep,
    ]),
    [
      [0, 0.5, 90, 1, -1],
      [4.37, 5.6, 180, 0.95, -1],
      [6.5, 4.43, 90, 0.95, -1],
      [6.44, 4.32, 180, 0.95, 1],
    ],
  )
  old.version = 2
  old.doors = {
    ...initial.doors,
    glassDoor: { ...initial.doors.entry, side: 'left', width: 0.85, offset: 0.15 },
    room3: { ...initial.doors.room3, offset: 0.11 },
    room1: { ...initial.doors.room1, offset: 0.66 },
  }
  const fromV2 = parseProject(JSON.stringify(old))
  assert.equal(fromV2.doors.room1.offset, 0.66)
  assert.deepEqual(fromV2.cameras, p.cameras)
  assert.deepEqual(parseProject(serialize(fromV2)), fromV2)
})

test('v3 keeps a manually positioned room 1 door, room 2 wall, glass and camera poses', () => {
  const previous = JSON.parse(serialize(initial))
  previous.version = 3
  delete previous.layout.east1
  delete previous.layout.passageWidth
  delete previous.layout.passageOffset
  previous.layout.west2 = 6.6
  previous.layout.west3 = previous.layout.right = 5.5
  previous.doors.room1.offset = 2.14
  previous.cameras[4].confirmed = true
  const p = parseProject(JSON.stringify(previous))
  assert.equal(p.version, 6)
  assert.equal(p.layout.east1, 4.85)
  assert.equal(p.layout.west2, 6.6)
  assert.equal(p.layout.right, 5.5)
  assert.equal(doorway(p.layout, p.doors, 'room1').x, 4.46)
  assert.equal(p.layout.passageWidth, 0.95)
  assert.deepEqual(JSON.parse(serialize(p)).cameras, previous.cameras)
  assert.deepEqual(parseProject(serialize(p)), p)
})

test('v4 replaces only the old glass door with an open passage at the right of the top wall', () => {
  const customized = translate(resizePassage(initial, 1.12), 'passage', 0, -0.36)
  const file = JSON.parse(serialize(customized))
  file.version = 4
  delete file.layout.glassPassageWidth
  delete file.layout.glassPassageOffset
  delete file.layout.glassPassageSide
  file.doors.glassDoor = { ...file.doors.entry, side: 'left', offset: 0.15, width: 0.85 }
  const p = parseProject(JSON.stringify(file))
  assert.deepEqual(p, customized)
  const model = structure(p.layout, true, p.doors)
  const gap = glassPassage(p.layout)
  assert.equal(gap.side, 'top')
  assert.equal(gap.end, round(p.layout.right - 0.1))
  assert.equal(round(gap.end - gap.start), 0.95)
  assert.equal(model.doors.length, 4)
  assert.equal('glassDoor' in JSON.parse(serialize(p)).doors, false)
  assert.ok(model.walls.some((w) => w.handle === 'left' && w.y === p.layout.top && w.y2 === p.layout.bottom))
  const top = model.walls.filter((w) => w.handle === 'top')
  assert.equal(top.length, 1)
  assert.equal(top[0].x, p.layout.left)
  assert.equal(top[0].x2, gap.cutStart)
  assert.ok(top[0].x2 < gap.start)
})

test('glass opening tracks the wall and remains independent of all doors and storage', () => {
  const moved = translate(initial, 'west3', 0.36, 0)
  assert.equal(glassPassage(moved.layout).end, 5.7)
  const wider = updateGlassPassage(moved, { glassPassageWidth: 1.1 })
  assert.equal(glassPassage(wider.layout).start, 4.6)
  const centered = translate(wider, 'glassPassage', -0.6, 0)
  assert.equal(position(centered, 'glassPassage').x, 4)
  assert.equal(centered.layout.glassPassageOffset, 0.6)
  assert.equal(
    structure(centered.layout, true, centered.doors).walls.filter((w) => w.handle === 'top').length,
    2,
  )
  const left = translate(centered, 'glassPassage', -10, 0)
  const narrower = updateGlassPassage(left, { glassPassageWidth: 0.9 })
  assert.equal(glassPassage(narrower.layout).start, glassPassage(left.layout).start)
  const free = dockGlass(narrower, false)
  assert.equal(free.layout.glassPassageOffset, glassPassage(free.layout).maxOffset)
  for (const side of glassSides) {
    const p = updateGlassPassage(free, { glassPassageSide: side })
    const gap = glassPassage(p.layout)
    assert.equal(gap.side, side)
    assert.deepEqual(storageBay(p.layout), storageBay(initial.layout))
    assert.deepEqual(p.doors, free.doors)
    assert.equal(p.cameras, initial.cameras)
    assert.deepEqual(parseProject(serialize(p)), p)
  }
})

test('room 2 storage has a solid room 1 partition, a closed top and a clear 95 cm opening', () => {
  const { layout, doors } = initial
  const { east1, west2, lobby } = layout
  const bay = storageBay(layout)
  const model = structure(layout, true, doors)
  assert.equal(east1, 4.75)
  assert.equal(bay.width, 1.75)
  assert.equal(round(bay.end - bay.start), 0.95)
  assert.equal(bay.end, depth - 0.07)
  assert.ok(
    model.walls.some(
      (w) => w.kind === 'partition' && w.x === east1 && w.x2 === east1 && w.y === lobby && w.y2 === depth,
    ),
  )
  assert.ok(
    model.walls.some(
      (w) => w.kind === 'partition' && w.y === lobby && w.y2 === lobby && w.x <= east1 && w.x2 === west2,
    ),
  )
  assert.ok(model.walls.some((w) => w.handle === 'west2' && w.y2 === bay.start))
  assert.ok(!model.walls.some((w) => w.x === west2 && w.x2 === west2 && w.y2 > bay.start))
  assert.equal(model.doors.length, 4)
  assert.ok(model.doors.every((d) => d.centerX !== west2 || d.centerY < lobby))
  const wider = translate(initial, 'east1', -0.25, 0)
  assert.equal(storageBay(wider.layout).width, 2)
  assert.equal(wider.layout.west2, west2)
  assert.equal(doorway(wider.layout, wider.doors, 'room1').x, 4.12)
  const moved = translate(wider, 'west2', 0.25, 0)
  assert.equal(moved.layout.east1, 4.5)
  assert.equal(storageBay(moved.layout).width, 2.25)
  assert.equal(moved.cameras, initial.cameras)
})

test('storage passage slides, changes width and stays flush when either adjoining wall moves', () => {
  const centered = translate(initial, 'passage', 0, -1)
  const { layout, doors } = centered
  const bay = storageBay(layout)
  assert.equal(layout.passageOffset, 1)
  const divider = structure(layout, true, doors).walls.filter((w) => w.handle === 'west2')
  assert.ok(divider.some((w) => w.y2 === bay.start))
  assert.ok(divider.some((w) => w.y === bay.end))
  const wider = resizePassage(centered, 1.15)
  assert.equal(storageBay(wider.layout).end, bay.end)
  const top = translate(wider, 'passage', 0, -20)
  assert.equal(storageBay(top.layout).start, 5.65)
  const moved = translate(resizePassage(top, 0.8), 'lobby', 0, 0.4)
  assert.equal(storageBay(moved.layout).start, 6.05)
  const flush = translate(moved, 'passage', 0, 20)
  assert.equal(storageBay(flush.layout).end, storageBay(initial.layout).end)
  assert.equal(flush.layout.passageWidth, 0.8)
  const smallest = translate(resizePassage(flush, 20), 'lobby', 0, 20)
  assert.ok(validLayout(smallest.layout))
  assert.equal(smallest.cameras, initial.cameras)
  for (const p of [centered, wider, top, moved, flush, smallest])
    assert.deepEqual(parseProject(serialize(p)), p)
})

test('door position is independent of hinges, swing, and the other three doors', () => {
  for (const id of doorIds) {
    const before = position(initial, id)
    const spec = initial.doors[id]
    const flipped = updateDoor(initial, id, { hingeAtEnd: !spec.hingeAtEnd, outward: true })
    assert.deepEqual(position(flipped, id), before)
    const moved = translate(flipped, id, 0.01, 0.01)
    const axis = doorway(moved.layout, moved.doors, id).axis
    assert.equal(Math.round((position(moved, id)[axis]! - before[axis]!) * 100), 1)
    assert.equal(moved.cameras, initial.cameras)
    for (const other of doorIds) if (other !== id) assert.deepEqual(moved.doors[other], initial.doors[other])
    assert.deepEqual(parseProject(serialize(moved)), moved)
  }
})

test('room 2 and 3 move independently in both directions and meet without duplicate walls', () => {
  const a = translate(initial, 'west2', 1, 0)
  assert.equal(a.layout.west3, 5.44)
  assert.equal(a.layout.west2, 7.5)
  assert.equal(doorway(a.layout, a.doors, 'room2').x, 7.5)
  const b = translate(a, 'west3', 0.25, 0)
  assert.equal(b.layout.west3, 5.69)
  assert.equal(b.layout.right, b.layout.west3)
  assert.equal(b.layout.west2, a.layout.west2)
  assert.equal(b.layout.left, a.layout.left)
  const c = translate(b, 'north2', 0, 0.5)
  assert.equal(c.layout.north2, 4.82)
  assert.equal(c.layout.south3, b.layout.south3)
  const extended = translate(c, 'north2', 0, 1.4)
  assert.equal(extended.layout.north2, 6.22)
  assert.equal(extended.layout.lobby, 5.6)
  assert.equal(extended.layout.south3, 4.32)
  const d = translate(c, 'south3', 0, -0.1)
  assert.equal(d.layout.north2, c.layout.north2)
  assert.equal(d.layout.south3, 4.22)
  const joined = translate(d, 'north2', 0, -2)
  assert.equal(joined.layout.north2, joined.layout.south3)
  assert.equal(
    structure(joined.layout, true, joined.doors).walls.filter((w) => w.handle === 'split').length,
    1,
  )
  assert.deepEqual(parseProject(serialize(d)), d)
  assert.equal(d.cameras, initial.cameras)
})

test('repeated door and partition edits cannot fill openings or remove an editing handle', () => {
  let p = initial,
    seed = 5601
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const pick = <T>(a: readonly T[]) => a[Math.floor(rand() * a.length)]
  for (let i = 0; i < 4200; i++) {
    const key = pick([...doorIds, ...handles]),
      d = pick(doorIds)
    const r = rand()
    p =
      r < 0.06
        ? dockGlass(p, !p.layout.attached)
        : r < 0.19
          ? updateDoor(p, d, { side: pick(sidesFor(p.layout, d)), width: rand() * 1.5 + 0.5 })
          : translate(p, key, rand() * 8 - 4, rand() * 8 - 4)
    assert.ok(validLayout(p.layout) && validDoors(p.layout, p.doors))
    const { walls, doors } = structure(p.layout, true, p.doors)
    for (const door of doors) {
      const { centerX: x, centerY: y, pos, size } = door
      for (const w of walls) {
        const obstructed =
          door.axis === 'y'
            ? w.x === w.x2 && w.x === x && w.y < pos + size - 0.001 && w.y2 > pos + 0.001
            : w.y === w.y2 && w.y === y && w.x < pos + size - 0.001 && w.x2 > pos + 0.001
        assert.ok(!obstructed, 'blocked ' + door.id + ' after ' + i + ' changes')
      }
    }
    const bay = storageBay(p.layout)
    const gap = glassPassage(p.layout)
    assert.ok(
      !walls.some(
        (w) =>
          w.handle === gap.side &&
          (gap.upright ? w.y < gap.end && w.y2 > gap.start : w.x < gap.end && w.x2 > gap.start),
      ),
    )
    assert.equal(round(bay.end - bay.start), p.layout.passageWidth)
    assert.ok(!walls.some((w) => w.handle === 'west2' && w.y < bay.end && w.y2 > bay.start))
    for (const k of ['east1', 'west2', 'west3', 'lobby', 'north2', 'south3']) {
      assert.ok(
        walls.some((w) => w.handle === k || (['north2', 'south3'].includes(k) && w.handle === 'split')),
      )
    }
    if (i % 10 === 0) p = parseProject(serialize(p))
  }
})

test('attached glass shares a solid wall, detaches, and never leaves a blocked opening', () => {
  const attached = structure(initial.layout, true, initial.doors)
  assert.equal(attached.walls.filter((w) => w.handle === 'right').length, 0)
  assert.ok(
    attached.walls.some(
      (w) => w.handle === 'west3' && w.x === sketch.right && w.y <= sketch.top && w.y2 >= sketch.bottom,
    ),
  )
  const free = dockGlass(initial, false)
  assert.ok(!free.layout.attached)
  assert.ok(free.layout.right < free.layout.west3)
  const changed = updateGlassPassage(free, { glassPassageSide: 'right' })
  assert.equal(changed.layout.glassPassageSide, 'right')
  const docked = dockGlass(changed, true)
  assert.equal(docked.layout.right, docked.layout.west3)
  assert.equal(docked.layout.glassPassageSide, 'top')
  assert.equal(docked.cameras, initial.cameras)
})
test('dragging a door to another wall snaps it there and the old wall closes', () => {
  const p = dragDoor(initial, 'room2', 2, -0.58, 0.3)
  assert.equal(p.doors.room2.side, 'top')
  assert.deepEqual(position(p, 'room2'), { x: 8.03 })
  const intoStorage = dragDoor(p, 'room2', -2, 2, 0.3)
  assert.equal(intoStorage.doors.room2.side, 'top')
  const back = dragDoor(p, 'room2', -2, 0.65, 0.3)
  assert.equal(back.doors.room2.side, 'left')
  assert.equal(position(back, 'room2').y, 4.5)
  assert.deepEqual(p.doors.room3, initial.doors.room3)
  assert.ok(!exposedGlassSides(p.layout).includes('right'))
})
test('every interior door switches walls and leaves a clear opening through shared partitions', () => {
  const free = dockGlass(initial, false)
  assert.deepEqual(exposedGlassSides(free.layout), glassSides)
  for (const id of doorIds)
    for (const side of sidesFor(free.layout, id)) {
      let p = updateDoor(free, id, { side })
      assert.equal(p.doors[id].side, side)
      for (const delta of [0.15, 20, -20]) {
        for (const key of [...handles, ...doorIds]) {
          p = translate(p, key, delta, delta)
          assert.ok(validLayout(p.layout))
          assert.ok(validDoors(p.layout, p.doors))
          const { walls, doors } = structure(p.layout, true, p.doors)
          for (const { centerX: x, centerY: y } of doors) {
            assert.ok(
              !walls.some(
                (w) =>
                  (w.x === w.x2 && w.x === x && w.y <= y && w.y2 >= y) ||
                  (w.y === w.y2 && w.y === y && w.x <= x && w.x2 >= x),
              ),
            )
          }
          assert.deepEqual(parseProject(serialize(p)), p)
        }
      }
    }
})
