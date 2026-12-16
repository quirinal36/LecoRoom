import assert from 'node:assert/strict'
import test from 'node:test'
import { capacity } from '../src/lib/booking'
import { furnitureSchema, item, station, transform, specs } from '../src/mapper/furniture'
import { walkArea, walkObstacles, walkStart, walkStep } from '../src/mapper/navigation'
import { initial, publicTour, tourSchema, parseProject, serialize } from '../src/mapper/project'
import { areas, contents, entry, greeting, placeDesk, reception, roomOf, seatView } from '../src/tour/space'
import { stamp } from '../src/mapper/lightmap'

const tour = publicTour(initial)
test('room 3 maps to A, room 2 to B, with one workstation for each place', () => {
  for (const a of ['방 3', '방 2'] as const) {
    const room = a === '방 3' ? 'A' : 'B'
    assert.equal(roomOf(a), room)
    const list = contents(tour, a)
    for (const kind of ['desk', 'chair', 'pc', 'monitor']) {
      const parts = list.filter((f) => f.kind === kind)
      assert.equal(parts.length, capacity[room])
      assert.equal(new Set(parts.map((f) => f.group)).size, capacity[room])
      if (kind === 'pc') assert.ok(parts.every((f) => f.spec === specs))
    }
    for (const chair of list.filter((f) => f.kind === 'chair')) {
      const view = seatView(chair)
      const monitor = list.find((f) => f.group === chair.group && f.kind === 'monitor')!
      assert.equal(view.heading, chair.angle)
      assert.ok(view.height > chair.height && view.height < 1.4)
      assert.ok(Math.abs(view.x - monitor.x) < 0.01)
      assert.ok((view.y - monitor.y) * Math.cos((view.heading * Math.PI) / 180) > 0.5)
    }
  }
  assert.equal(roomOf('방 2 창고'), 'B')
  assert.equal(roomOf('유리방'), undefined)
})
test('v5 migration retains cameras, geometry and doors, v6 roundtrips a custom inventory', () => {
  const legacy = JSON.parse(serialize(initial))
  legacy.version = 5
  legacy.cameras.forEach((c: { confirmed: boolean }) => (c.confirmed = true))
  delete legacy.furniture
  const edited = parseProject(JSON.stringify(legacy))
  assert.equal(edited.version, 6)
  const upgraded = JSON.parse(serialize(edited))
  assert.deepEqual(upgraded.cameras, legacy.cameras)
  assert.deepEqual(upgraded.layout, legacy.layout)
  assert.deepEqual(upgraded.doors, legacy.doors)
  edited.furniture = station('test', 2, 3, 90)
  assert.deepEqual(parseProject(serialize(edited)), edited)
  edited.furniture = []
  assert.equal(parseProject(serialize(edited)).furniture.length, 0)
})
test('rotate and move a set without changing the original coordinates', () => {
  const group = station('front', 2, 3)
  const moved = transform(group, group[0], 1, 0.2, 90)
  assert.equal(moved[0].x, 3)
  assert.equal(moved[1].x, 2.48)
  assert.equal(moved[1].y, 3.16)
  assert.equal(moved[2].angle, 90)
  assert.equal(group[0].x, 2)
  assert.deepEqual(transform(moved, moved[0], -1, -0.2, -90), group)
})
test('public export removes private photos and hidden objects, accepts only bounded geometry and local images', () => {
  const project = structuredClone(initial)
  project.furniture[0].visible = false
  project.furniture[0].name = 'private-name'
  project.furniture[0].image = 'data:image/png;base64,aGlkZGVu'
  const data = tourSchema.parse(publicTour(project))
  assert.equal(data.furniture.length, project.furniture.length - 1)
  assert.doesNotMatch(JSON.stringify(data), /private-name|aGlkZGVu|cameras|\.jpg|room_imgs|\.pdf/)
  assert.equal(tourSchema.safeParse(project).success, false)
  assert.equal(tourSchema.safeParse({ ...data, cameras: [] }).success, false)
  assert.equal(tourSchema.safeParse({ ...data, furniture: project.furniture }).success, false)
  const f = data.furniture[0]
  for (const bad of [
    { x: 0 },
    { y: 0 },
    { x: 12.75, y: 8.8 },
    { angle: 360 },
    { z: 2.6 },
    { depth: -1 },
    { image: 'https://example.com/img' },
    { image: 'data:image/svg+xml;base64,ZXZpbA==' },
  ]) {
    assert.equal(furnitureSchema.safeParse([{ ...f, ...bad }]).success, false)
  }
  assert.equal(furnitureSchema.safeParse([f, f]).success, false)
})
test('a desk placed in the editor stays put, and the guide stands behind it whichever way it turns', () => {
  const auto = placeDesk(tour)!
  assert.ok(!auto.plan.furniture.some((f) => f.id === 'lobby-bench'))
  assert.equal(auto.desk.angle, 0)
  // Placing the automatic desk for good changes nothing on the first screen.
  assert.deepEqual(reception(auto.plan), reception(tour))
  for (const [angle, dx, dy] of [
    [0, 0, -0.6],
    [90, 0.6, 0],
    [180, 0, 0.6],
    [270, -0.6, 0],
  ]) {
    const desk = item('counter', 'mine', 1.5, 2.6, angle)
    const data = tourSchema.parse({ ...tour, furniture: [...tour.furniture, desk] })
    const post = reception(data)
    assert.deepEqual(post.desk, desk)
    assert.deepEqual(post.data, data)
    assert.ok(Math.abs(post.guide.x - desk.x - dx) < 1e-9 && Math.abs(post.guide.y - desk.y - dy) < 1e-9)
    const view = greeting(data, post.guide, post.desk)
    assert.equal(walkArea(data.layout, view), '로비')
    assert.ok(walkStart(view, walkObstacles(data)).x === view.x)
    // The bench is the visitor's own affair now, and the desk does not void the baked light.
    assert.equal(
      stamp(data.layout, data.doors, data.furniture),
      stamp(tour.layout, tour.doors, tour.furniture),
    )
  }
})
test('furnished routes reach all doors and doorless openings and block furniture', () => {
  const world = walkObstacles(tour)
  for (const a of areas) assert.equal(walkArea(tour.layout, walkStart(entry(tour.layout, a), world)), a)
  const go = (x: number, y: number, heading: number, dt: number) => {
    const p = { ...initial.cameras[0], x, y, heading }
    return walkStep(p, world, new Set(['forward']), dt)
  }
  assert.equal(walkArea(tour.layout, go(4.85, 0.95, 180, 1)), '유리방')
  assert.equal(walkArea(tour.layout, go(7.02, 8.72, 270, 1)), '방 2 창고')
  assert.equal(walkArea(tour.layout, go(3.85, 4.75, 180, 1)), '방 1')
  assert.equal(walkArea(tour.layout, go(5.5, 4.9, 90, 1)), '방 2')
  assert.equal(walkArea(tour.layout, go(5.95, 5, 0, 1)), '방 3')
  assert.ok(go(1.65, 8.3, 0, 2).y > 6.8)
  assert.ok(go(7, 2.81, 90, 2).x > 10)
})
