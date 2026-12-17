import assert from 'node:assert/strict'
import test from 'node:test'
import {
  calculate,
  billRows,
  plainItems,
  courseSubtotal,
  cancellable,
  inRange,
  kstDay,
  periods,
  shift,
  totals,
  unavailable,
  type Period,
  type Picked,
  type Room,
} from '../src/lib/booking'
import { checkout, quotation, items as parseItems } from '../worker/validation'
import { courses } from '../src/lib/courses'

const now = Date.parse('2026-12-14T14:20:00+09:00')
const [fri, sat, sun] = ['2026-12-18', '2026-12-19', '2026-12-20']
const pick = (day: string, room: Room = 'A', period: Period = 'day'): Picked => ({ day, room, period })
const amount = (...items: Picked[]) => totals(calculate(items, now)).total
test('one flat course fee per daytime slot regardless of headcount, no weekend discount on tuition', () => {
  assert.deepEqual(
    courses.map((c) => c.id),
    ['homepage', 'features', 'office', 'marketing', 'academy'],
  )
  for (const course of courses) {
    const day = { ...pick(fri), courseId: course.id }
    for (const people of [1, 15]) {
      const parsed = parseItems.parse([{ ...day, people }])
      const lines = calculate(parsed, now)
      assert.deepEqual(plainItems(lines), [day])
      assert.equal(lines[0].courseTitle, course.title)
      assert.equal(lines[0].total, 1320000)
    }
    const lines = calculate([{ ...day, day: sat }, day, pick(sat, 'A', 'evening')], now)
    assert.equal(lines[1].total, 1254000)
    assert.equal(courseSubtotal(lines), 1200000)
    assert.equal(totals(lines).total, 2871000)
    const rows = billRows(lines)
    assert.equal(rows.length, 5)
    assert.equal(
      rows.reduce((sum, row) => sum + row.net + row.tax, 0),
      totals(lines).total,
    )
  }
})
test('courses cannot be duplicated, forged, or attached to five-hour evenings', () => {
  const day = { ...pick(fri), courseId: 'office' }
  assert.throws(() => amount(day, { ...day, courseId: 'academy' }))
  assert.throws(() => amount({ ...day, period: 'evening' }))
  assert.throws(() => amount({ ...day, courseId: 'tour3d' }))
  assert.throws(() => parseItems.parse([{ ...day, courseId: 'stack' }]))
  assert.throws(() => parseItems.parse([{ ...day, courseNet: 1 }]))
})
test('KST dates include today and day 60 only, including across a year', () => {
  assert.equal(kstDay(Date.parse('2026-12-13T15:00:00Z')), '2026-12-14')
  const today = kstDay(now)
  assert.equal(shift(today, 60), '2027-02-12')
  for (let i = -1; i <= 61; i++) assert.equal(inRange(shift(today, i), now), i >= 0 && i <= 60)
  assert.equal(inRange('2026-12-32', now), false)
  assert.equal(inRange('2027-01-00', now), false)
  assert.equal(unavailable(pick(today), now, []), '마감')
  assert.equal(unavailable(pick(today, 'A', 'evening'), now, []), '')
  assert.equal(unavailable(pick(sat, 'A', 'evening'), Date.parse(sat + 'T18:00:00+09:00'), []), '마감')
})
test('night takes no reservations on any date', () => {
  for (const day of [fri, sat, sun]) {
    assert.equal(unavailable(pick(day, 'A', 'night'), now, []), '미운영')
    assert.throws(() => amount(pick(day, 'A', 'night')))
  }
})
test('price is per room, no consecutive discount, weekends before VAT', () => {
  assert.equal(amount(pick(fri)), 660000)
  assert.equal(amount(pick(fri), pick(sat)), 1254000)
  assert.equal(amount(pick(sat, 'A', 'evening'), pick(sun, 'A', 'evening')), 594000)
  assert.deepEqual(totals(calculate([pick(sat, 'A', 'evening')], now)), {
    base: 300000,
    discount: 30000,
    net: 270000,
    tax: 27000,
    total: 297000,
  })
})
test('a paid booking can be cancelled until the day before its first day', () => {
  const at = (t: string) => Date.parse(t + '+09:00')
  assert.equal(cancellable([pick(sat), pick(sun)], at(fri + 'T23:59:59')), true)
  assert.equal(cancellable([pick(sat), pick(sun)], at(sat + 'T00:00:00')), false)
  assert.equal(cancellable([pick(sun), pick(sat)], at(sat + 'T12:00:00')), false)
  assert.equal(cancellable([pick(sat)], at(sun + 'T09:00:00')), false)
})
test('B room takes no reservations for now', () => {
  for (const p of periods)
    for (const day of [fri, sat, sun]) {
      assert.equal(unavailable(pick(day, 'B', p), now, []), '미운영')
      assert.throws(() => amount(pick(day, 'B', p)))
    }
})
test('a headcount from an older page is accepted and dropped', () => {
  const company = {
    company: '테스트',
    businessNo: '123-45-67890',
    contact: '담당자',
    phone: '063-000-0000',
    email: 'test@example.invalid',
  }
  const parsed = quotation.parse({ company, items: [{ ...pick(sat), people: 3 }] })
  assert.deepEqual(parsed.items, [pick(sat)])
})
test('no duplicates or blocked slots', () => {
  assert.throws(() => amount(pick(sun), pick(sun)))
  assert.throws(() => calculate([pick(sat)], now, [sat + '/A/day']))
  assert.equal(amount(pick(sat, 'A', 'evening')), 297000)
})
test('five quote fields required. No client prices or hourly plan in a line', () => {
  const company = {
    company: '테스트',
    businessNo: '123-45-67890',
    contact: '담당자',
    phone: '063-000-0000',
    email: 'test@example.invalid',
  }
  const items = [pick(sat)]
  assert.equal(quotation.parse({ company, items }).company.businessNo, '1234567890')
  for (const field of Object.keys(company))
    assert.equal(quotation.safeParse({ company: { ...company, [field]: '' }, items }).success, false)
  for (const item of [
    { ...pick(sat), amount: 1 },
    { ...pick(sat), period: 'hourly' },
  ])
    assert.equal(quotation.safeParse({ company, items: [item] }).success, false)
  assert.equal(
    checkout.safeParse({
      items,
      contact: '담당자',
      amount: 594000,
      mobile: '01000000000',
      proof: 'invoice',
      agreed: true,
    }).success,
    false,
  )
})
