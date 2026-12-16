import assert from 'node:assert/strict'
import test from 'node:test'
import { item } from '../src/mapper/furniture'
import { walkArea, walkClear, walkObstacles } from '../src/mapper/navigation'
import {
  initial,
  parseProject,
  publicTour,
  serialize,
  tourSchema,
  type TourData,
} from '../src/mapper/project'
import { doorway, type Point } from '../src/mapper/room'
import { blockedSegments, defaultRoute, planRoute, routeThrough } from '../src/tour/route'

function verify(data: TourData) {
  const original = JSON.stringify(data)
  const obstacles = walkObstacles(data)
  const route = planRoute(data, obstacles)
  assert.ok(route)
  assert.ok(route.duration > 18 && route.duration < 45)
  const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
  const zones: string[] = []
  const doorA = doorway(data.layout, data.doors, 'room3')
  const doorB = doorway(data.layout, data.doors, 'room2')
  let last = route.sample(0)
  let farA = 0
  let crossedA = 0
  let crossedB = 0
  for (let i = 0; i <= Math.ceil(route.duration * 60); i++) {
    const pose = route.sample(i / 60)
    assert.ok(walkClear(pose, obstacles), 'collision at ' + i)
    assert.ok(distance(pose, last) <= 1.41 / 60, 'position jump at ' + i)
    const turn = Math.abs(((pose.heading - last.heading + 540) % 360) - 180)
    assert.ok(turn < 3, 'abrupt turn at ' + i)
    const area = walkArea(data.layout, pose)
    const zone = area === '로비' && pose.x >= data.layout.left && pose.y >= data.layout.bottom ? '복도' : area
    if (zones.at(-1) !== zone) zones.push(zone)
    if (area === '방 3') farA = Math.max(farA, pose.x - data.layout.west3)
    const prev = walkArea(data.layout, last)
    if (area !== prev) {
      if (area === '방 3' || prev === '방 3') {
        assert.ok(Math.abs(pose.x - doorA.centerX) < doorA.size / 2)
        crossedA++
      }
      if (area === '방 2') {
        assert.ok(Math.abs(pose.y - doorB.centerY) < doorB.size / 2)
        crossedB++
      }
    }
    last = pose
  }
  assert.deepEqual(zones, ['로비', '복도', '방 3', '복도', '방 2'])
  assert.equal(crossedA, 2)
  assert.equal(crossedB, 1)
  assert.ok(farA > 5 && last.x - data.layout.west2 > 3.5)
  const facing = (Math.atan2(doorB.centerX - last.x, last.y - doorB.centerY) * 180) / Math.PI
  assert.ok(Math.abs(((last.heading - facing + 540) % 360) - 180) < 0.001)
  assert.deepEqual(route.sample(route.duration + 60), last)
  assert.equal(JSON.stringify(data), original)
}

test('the guided walk visits both rooms via the corridor, returns from A and stops facing the B door', () => {
  verify(publicTour(initial))
})
test('the guided walk follows edited doors and avoids furniture in the lobby', () => {
  const data = structuredClone(publicTour(initial))
  data.doors.room2.offset = 0.22
  data.doors.room3.width = 0.8
  data.doors.room3.offset = 0.2
  data.furniture.push(item('other', 'test-block', 1.4, 2.8))
  verify(tourSchema.parse(data))
})
test('a blocked B doorway disables autoplay instead of walking through the obstruction', () => {
  const data = publicTour(initial)
  const d = doorway(data.layout, data.doors, 'room2')
  data.furniture.push({ ...item('shelf', 'wall', d.centerX, d.centerY), depth: 1.2 })
  assert.equal(planRoute(data), null)
})

function walkThrough(data: TourData) {
  const obstacles = walkObstacles(data)
  const route = planRoute(data, obstacles)!
  const zones: string[] = []
  let last = route.sample(0)
  for (let i = 0; i <= Math.ceil(route.duration * 60); i++) {
    const pose = route.sample(i / 60)
    assert.ok(walkClear(pose, obstacles), 'collision at ' + i)
    assert.ok(Math.hypot(pose.x - last.x, pose.y - last.y) <= 1.41 / 60, 'position jump at ' + i)
    assert.ok(Math.abs(((pose.heading - last.heading + 540) % 360) - 180) < 3, 'abrupt turn at ' + i)
    const area = walkArea(data.layout, pose)
    if (zones.at(-1) !== area) zones.push(area)
    last = pose
  }
  assert.deepEqual(route.sample(route.duration + 60), last)
  return { route, zones, last }
}
test('the editor starts from a drawn copy of the automatic walk', () => {
  const data = publicTour(initial)
  const points = defaultRoute(data)!
  assert.ok(points.length >= 8 && points.length <= 20)
  assert.ok(blockedSegments(points, walkObstacles(data)).every((b) => !b))
  const drawn = tourSchema.parse({ ...data, route: points })
  const { route, zones, last } = walkThrough(drawn)
  assert.deepEqual(zones, ['로비', '방 3', '로비', '방 2'])
  assert.ok(Math.abs(route.duration - planRoute(data)!.duration) < 6)
  assert.equal(Math.round(last.heading), points.at(-1)!.look)
  assert.equal(last.pitch, -6)
})
test('a drawn route is followed, with a stop that looks around and waits', () => {
  const data = publicTour(initial)
  const start = defaultRoute(data)![0]
  const route = [
    start,
    { x: start.x + 1.2, y: start.y, look: 180, pause: 2 },
    { x: start.x + 0.2, y: start.y + 0.9 },
  ]
  assert.ok(blockedSegments(route, walkObstacles(data)).every((b) => !b))
  const drawn = tourSchema.parse({ ...data, route })
  const { last, zones, route: walk } = walkThrough(drawn)
  assert.deepEqual(zones, ['로비'])
  assert.ok(Math.hypot(last.x - route[2].x, last.y - route[2].y) < 1e-9)
  let held = 0
  for (let t = 0; t < walk.duration; t += 0.05) {
    const p = walk.sample(t)
    if (Math.abs(p.heading - 180) < 1e-6 && p.pitch === -6) held += 0.05
  }
  assert.ok(held > 1.9 && held < 2.2)
  assert.ok(walk.duration < 12)
})
test('a drawn route through a wall is not walked. Visitors get the automatic walk', () => {
  const data = publicTour(initial)
  const points = defaultRoute(data)!
  const through = [points[0], { x: 10, y: 8 }]
  assert.deepEqual(blockedSegments(through, walkObstacles(data)), [true])
  assert.equal(routeThrough(through, data), null)
  const fallback = planRoute({ ...data, route: through })!
  assert.equal(fallback.duration, planRoute(data)!.duration)
  assert.equal(routeThrough([points[0]], data), null)
})
test('the drawn route is saved with the project and published with the tour', () => {
  const route = defaultRoute(publicTour(initial))!
  const project = parseProject(serialize({ ...initial, route }))
  assert.deepEqual(project.route, route)
  assert.deepEqual(publicTour(project).route, route)
  assert.equal('route' in publicTour({ ...initial, route: route.slice(0, 1) }), false)
  assert.equal('route' in publicTour(initial), false)
  assert.equal(
    tourSchema.safeParse({ ...publicTour(initial), route: [{ x: -1, y: 2 }, route[0]] }).success,
    false,
  )
})
