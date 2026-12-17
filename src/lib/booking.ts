import { courseById, courseFee } from './courses'

export const rooms = ['A', 'B'] as const
export type Room = (typeof rooms)[number]
// Rooms that take reservations. B is closed for now and hidden from the booking screens.
export const bookable: readonly Room[] = ['A']
export const capacity = { A: 15, B: 12 }
export const periods = ['night', 'day', 'evening'] as const
export type Period = (typeof periods)[number]
export const plan = {
  night: { name: '나잇', start: 0, end: 8, hours: '00:00 – 08:00', A: 300000, B: 300000 },
  day: { name: '데이', start: 9, end: 18, hours: '09:00 – 18:00', A: 600000, B: 600000 },
  evening: { name: '이브닝', start: 18, end: 23, hours: '18:00 – 23:00', A: 300000, B: 150000 },
}
export const days = ['일', '월', '화', '수', '목', '금', '토']
export const won = (n: number) => n.toLocaleString('ko-KR') + '원'
export const kstDay = (now: number) => new Date(now + 9 * 3600000).toISOString().slice(0, 10)
export const weekday = (day: string) => new Date(day + 'T00:00:00Z').getUTCDay()
export const weekend = (day: string) => [0, 6].includes(weekday(day))
export const shift = (day: string, delta: number) =>
  new Date(Date.parse(day + 'T00:00:00Z') + delta * 86400000).toISOString().slice(0, 10)
export function dateLabel(day: string, year = false) {
  const [y, m, d] = day.split('-')
  return (year ? y + '년 ' : '') + Number(m) + '월 ' + Number(d) + '일 (' + days[weekday(day)] + ')'
}
export function inRange(day: string, now: number) {
  const today = kstDay(now)
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(day) &&
    day >= today &&
    day <= shift(today, 60) &&
    Number.isFinite(weekday(day)) &&
    shift(day, 0) === day
  )
}
export interface Slot {
  day: string
  room: Room
  period: Period
}
// A booking is for the whole room, so a line carries no headcount.
export type Picked = Slot & { courseId?: string }
export const slotKey = (s: Slot) => [s.day, s.room, s.period].join('/')
// Periods that take no reservations on any date. They stay on screen, greyed out.
export const closed: readonly Period[] = ['night']
export const open = (s: Slot) =>
  bookable.includes(s.room) &&
  !closed.includes(s.period) &&
  (s.room === 'A' || s.period === 'evening' || weekday(s.day) === 0)
export const starts = (s: Slot) => Date.parse(s.day + 'T00:00:00+09:00') + plan[s.period].start * 3600000
// Every date from one day to another, both included.
export const between = (from: string, to: string) =>
  Array.from({ length: (Date.parse(to) - Date.parse(from)) / 86400000 + 1 }, (_, i) => shift(from, i))
// One period of one room over several days: the days already in the cart and the days that can be added.
export function across(
  days: string[],
  room: Room,
  period: Period,
  items: Picked[],
  now: number,
  taken: string[],
) {
  const keys = new Set(items.map(slotKey))
  const all = days.map((day) => ({ day, room, period }))
  return {
    mine: all.filter((s) => keys.has(slotKey(s))),
    free: all.filter((s) => !keys.has(slotKey(s)) && !unavailable(s, now, taken)),
  }
}
// A paid booking can be cancelled until the day before its first day of use.
export const cancellable = (lines: Slot[], now: number) => lines.every((l) => l.day > kstDay(now))
export function unavailable(s: Slot, now: number, taken: string[]) {
  if (!open(s)) return '미운영'
  if (!inRange(s.day, now) || starts(s) <= now) return '마감'
  return taken.includes(slotKey(s)) ? '예약 불가' : ''
}
export function price(s: Picked) {
  const base = plan[s.period][s.room]
  const discount = weekend(s.day) ? base / 10 : 0
  const course = s.courseId === undefined ? undefined : courseById(s.courseId)
  if (s.courseId !== undefined && (!course || s.period !== 'day'))
    throw new BookingError('강의는 데이 대관에 한 과정만 추가할 수 있습니다.')
  const net = base - discount + (course ? courseFee : 0)
  const tax = net / 10
  return {
    base,
    discount,
    net,
    tax,
    total: net + tax,
    ...(course && { courseTitle: course.title, courseNet: courseFee }),
  }
}
export type Line = Picked & ReturnType<typeof price>
export const courseSubtotal = (lines: Line[]) => lines.reduce((sum, l) => sum + (l.courseNet ?? 0), 0)
// Quotes and invoices itemize the class without reserving a second room slot.
export function billRows(lines: Line[]) {
  return lines.flatMap((l) => {
    const rental = {
      kind: 'rental',
      day: l.day,
      name: l.room + '실 ' + plan[l.period].name,
      hours: plan[l.period].hours,
      base: l.base,
      discount: l.discount,
      net: l.base - l.discount,
      tax: (l.base - l.discount) / 10,
    }
    return l.courseNet && l.courseTitle
      ? [
          rental,
          {
            kind: 'course',
            day: l.day,
            name: l.courseTitle,
            hours: '6시간',
            base: l.courseNet,
            discount: 0,
            net: l.courseNet,
            tax: l.courseNet / 10,
          },
        ]
      : [rental]
  })
}
export function totals(lines: ReturnType<typeof price>[]) {
  const sum = { base: 0, discount: 0, net: 0, tax: 0, total: 0 }
  for (const row of lines) for (const key of Object.keys(sum) as (keyof typeof sum)[]) sum[key] += row[key]
  return sum
}
export class BookingError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 401 | 403 | 404 | 409 | 429 | 502 | 503 = 400,
  ) {
    super(message)
  }
}
export function calculate(items: Picked[], now: number, taken: string[] = []): Line[] {
  if (!items.length) throw new BookingError('이용할 구간을 선택해 주세요.')
  const keys = new Set<string>()
  return items
    .map(({ day, room, period, courseId }) => {
      const item = { day, room, period, ...(courseId !== undefined && { courseId }) }
      if (!rooms.includes(room) || !periods.includes(period) || !inRange(day, now))
        throw new BookingError('예약 가능한 날짜와 구간을 확인해 주세요.')
      if (keys.has(slotKey(item))) throw new BookingError('같은 구간을 두 번 담을 수 없습니다.')
      keys.add(slotKey(item))
      if (unavailable(item, now, taken))
        throw new BookingError(
          dateLabel(day) + ' ' + room + '실 ' + plan[period].name + '은 예약할 수 없습니다.',
          409,
        )
      return { ...item, ...price(item) }
    })
    .sort((a, b) => starts(a) - starts(b) || a.room.localeCompare(b.room))
}
export type Company = { company: string; businessNo: string; contact: string; phone: string; email: string }
export type Invoice = Company & { ceo: string; address: string }
export interface Quote {
  id: string
  created: number
  company: Company
  lines: Line[]
  demo: boolean
}
export const proofs = {
  card: '카드 매출전표',
  invoice: '전자세금계산서',
  expense: '지출증빙용 현금영수증',
  income: '소득공제용 현금영수증',
}
export type Proof = keyof typeof proofs
export interface Checkout {
  items: Picked[]
  amount: number
  quoteId?: string
  contact: string
  mobile: string
  proof: Proof
  invoice?: Invoice
  agreed: boolean
}
export const statuses = {
  held: '결제 대기',
  confirming: '결제 확인 중',
  confirmed: '예약 확정',
  cancelled: '취소 완료',
  cancel_requested: '취소 검토 중',
  expired: '결제 만료',
  failed: '결제 실패',
}
export interface Order {
  id: string
  lines: Line[]
  created: number
  expires: number
  amount: number
  proof: Proof
  status: keyof typeof statuses
  receipt?: string
  jobs?: {
    kind: string
    state: string
    mode?: string | null
    approval?: string | null
    result?: string | null
  }[]
}
export interface Snapshot {
  now: number
  taken: string[]
  me: { name: string; admin: boolean } | null
  demo: boolean
  providers: { google: boolean; kakao: boolean }
  paymentKey: string | null
  email: boolean
}
export const subject = (q: Quote) => '[렛츠코딩라운지] 대관 견적서 ' + q.id
export const plainItems = (lines: Picked[]) =>
  lines.map(({ day, room, period, courseId }) => ({ day, room, period, ...(courseId && { courseId }) }))
