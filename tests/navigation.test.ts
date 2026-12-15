import assert from 'node:assert/strict'
import test from 'node:test'
import { initial, serialize } from '../src/mapper/project'
import { translate } from '../src/mapper/architecture'
import { eastAt, inside, structure } from '../src/mapper/room'
import {
  lookAround,
  walkArea,
  walkObstacles,
  walkStart,
  walkStep,
  type Motion,
} from '../src/mapper/navigation'

// Isolate the shell from the movable furnishings in these wall tests.
const shell = { ...initial, furniture: [] }
const walls = walkObstacles(shell)
const pose = (x: number, y: number, heading: number) => ({ ...initial.cameras[0], x, y, heading })
const go = (x: number, y: number, heading: number, seconds = 1, actions: Motion[] = ['forward']) =>
  walkStep(pose(x, y, heading), walls, new Set(actions), seconds)
const area = (p: ReturnType<typeof pose>) => walkArea(initial.layout, p)
const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} != ${b}`)

test('walking uses horizontal heading, normalized speed and a temporary pose', () => {
  const before = serialize(initial)
  const start = walkStart(initial.cameras[0], walls)
  const keys = new Set<Motion>(['forward'])
  const east = go(8, 6, 90)
  close(east.x, 9.65)
  close(east.y, 6)
  const ne = go(8, 6, 0, 1, ['forward', 'strafeRight'])
  close(Math.hypot(ne.x - 8, ne.y - 6), 1.65)
  const back = go(8, 6, 180, 0.25, ['back', 'fast'])
  close(back.y, 6 - 2.9 / 4)
  const turned = go(8, 6, 30, 1, ['left'])
  close(turned.heading, 295)
  close(go(8, 6, 340, 1, ['right']).heading, 75)
  close(lookAround(turned, 120, 180).pitch, 85)
  let p = pose(8, 6, 90)
  for (let i = 0; i < 60; i++) p = walkStep(p, walls, keys, 1 / 60)
  close(p.x, east.x)
  assert.equal(p.height, start.height)
  assert.notEqual(walkStep(start, walls, keys, 1).x, start.x)
  assert.equal(serialize(initial), before)
})

test('both doorless openings and all three room doors let a visitor through', () => {
  assert.equal(area(go(4.85, 0.95, 180)), '유리방')
  assert.equal(area(go(4.85, 2.4, 0, 0.76)), '로비')
  assert.equal(area(go(7.2, 8.72, 270)), '방 2 창고')
  assert.equal(area(go(5.6, 8.72, 90)), '방 2')
  assert.equal(area(go(3.85, 4.75, 180)), '방 1')
  assert.equal(area(go(5.5, 4.9, 90)), '방 2')
  assert.equal(area(go(5.95, 5, 0)), '방 3')
  assert.equal(structure(initial.layout, true, initial.doors).doors.length, 4)
})

test('glass, partitions, columns, door leaves and the perimeter block even long steps', () => {
  assert.ok(go(3.2, 0.9, 180, 2).y < 1.55)
  assert.ok(go(7.8, 7.3, 270, 4).x > 6.5)
  assert.ok(go(5.55, 8.7, 270, 3).x > 4.75)
  assert.ok(go(3.9, 1, 0, 3).y >= 0.5)
  assert.ok(go(3.7, 6.15, 90, 2).x < 4.37)
  assert.ok(go(1, 1, 270, 8).x > 0)
  const angled = go(10, 5, 90, 3)
  assert.ok(inside(angled))
  assert.ok(angled.x < eastAt(angled.y) - 0.2)
  const slide = go(1.65, 2, 120, 1.1)
  assert.ok(slide.x < 2.85 && slide.y > 2.8)
  const embedded = pose(3.9, 0, 0)
  const escaped = walkStart(embedded, walls)
  assert.ok(escaped.y >= 0.32 && inside(escaped))
  assert.deepEqual(embedded, pose(3.9, 0, 0))
})

test('collision follows edits to both openings and the visibility of partitions', () => {
  const a = translate(shell, 'glassPassage', -1.25, 0)
  const b = translate(a, 'passage', 0, -1.5)
  const next = walkObstacles(b)
  const step = (x: number, y: number, heading: number) =>
    walkStep(pose(x, y, heading), next, new Set(['forward']), 1)
  assert.equal(area(step(3.6, 0.95, 180)), '유리방')
  assert.equal(area(step(4.85, 0.95, 180)), '로비')
  assert.equal(area(step(7.2, 7.22, 270)), '방 2 창고')
  assert.equal(area(step(7.2, 8.72, 270)), '방 2')
  const hidden = walkObstacles({ ...shell, showPartitions: false })
  assert.ok(walkStep(pose(7.2, 7, 270), hidden, new Set(['forward']), 1).x < 6.5)
})
