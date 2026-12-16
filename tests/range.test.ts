import assert from 'node:assert/strict'
import test from 'node:test'
import { across, between, slotKey, type Picked } from '../src/lib/booking'

const now = Date.parse('2026-12-14T14:20:00+09:00')
test('a period lists every date, across a month and a year', () => {
  assert.deepEqual(between('2026-12-18', '2026-12-18'), ['2026-12-18'])
  assert.deepEqual(between('2026-12-30', '2027-01-02'), [
    '2026-12-30',
    '2026-12-31',
    '2027-01-01',
    '2027-01-02',
  ])
})
test('a period offers only the days that can still be booked', () => {
  const days = between('2026-12-18', '2026-12-21')
  const taken = ['2026-12-19/A/day']
  const cart: Picked[] = [{ day: '2026-12-18', room: 'A', period: 'day' }]
  const { mine, free } = across(days, 'A', 'day', cart, now, taken)
  assert.deepEqual(mine.map(slotKey), ['2026-12-18/A/day'])
  assert.deepEqual(free.map(slotKey), ['2026-12-20/A/day', '2026-12-21/A/day'])
  const none = across(between('2026-12-10', '2026-12-12'), 'A', 'day', [], now, [])
  assert.equal(none.mine.length + none.free.length, 0)
})
