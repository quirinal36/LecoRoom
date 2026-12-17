import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { walkArea, walkClear, walkObstacles } from '../src/mapper/navigation'
import { planRoute } from '../src/tour/route'
import { reception, greeting } from '../src/tour/space'
import { rideFrom } from '../src/tour/useScrollTour'
import { flight } from '../src/tour/flight'

test('the lobby flight follows the published aisles and slows its pan for turns', () => {
  const { data, guide, desk } = reception(JSON.parse(readFileSync('301-tour.json', 'utf8')))
  const home = greeting(data, guide, desk)
  const route = planRoute(data)
  assert.ok(route)
  const raw = rideFrom(home, route)
  const ride = flight(raw, data)
  const halfway = ride.sample(ride.duration / 2)
  const obstacles = walkObstacles(data)
  const areas: string[] = []
  let low = Infinity,
    high = 0
  let last = ride.sample(0)
  assert.equal(last.height, home.height)
  for (let i = 0; i <= Math.ceil(ride.duration * 60); i++) {
    const p = ride.sample(i / 60)
    const area = walkArea(data.layout, p)
    if (areas.at(-1) !== area) areas.push(area)
    assert.ok(walkClear(p, obstacles), 'collision at frame ' + i)
    assert.ok(Math.abs(((p.heading - last.heading + 540) % 360) - 180) * 60 < 42)
    assert.ok(Math.abs(p.pitch - last.pitch) * 60 < 15)
    assert.ok(Math.abs(p.height - last.height) * 60 < 0.5)
    low = Math.min(low, p.height)
    high = Math.max(high, p.height)
    last = p
  }
  assert.deepEqual(areas, ['로비', '방 3', '로비', '방 2'])
  assert.ok(high - low > 0.6)
  const end = raw.sample(raw.duration)
  assert.ok(Math.hypot(last.x - end.x, last.y - end.y) < 0.001)
  assert.ok(Math.abs(last.heading - end.heading) < 0.001)
  assert.deepEqual(ride.sample(ride.duration / 2), halfway)
})
