import {
  BookingError,
  kstDay,
  shift,
  starts,
  totals,
  type Line,
  type Order,
  type Checkout,
} from '../src/lib/booking'
import { uid } from './env'

export type Row = Omit<Order, 'lines'> & {
  lines: string
  owner: string
  mobile: string
  invoice: string | null
  payment_key: string | null
  demo: number
  paid_at: number | null
}
export async function taken(db: D1Database, now: number) {
  const today = kstDay(now)
  const result = await db
    .prepare(
      `SELECT s.day||'/'||s.room||'/'||s.period AS k FROM slots s
    LEFT JOIN orders o ON s.order_id=o.id WHERE s.day BETWEEN ? AND ?
    AND (s.order_id IS NULL OR o.status <> 'held' OR o.expires>?)`,
    )
    .bind(today, shift(today, 60), now)
    .all<{ k: string }>()
  return result.results.map((r) => r.k)
}
export function expire(db: D1Database, now: number) {
  return db.prepare("UPDATE orders SET status='expired' WHERE status='held' AND expires<=?").bind(now)
}
export function conflict(error: unknown): never {
  if (String(error).includes('UNIQUE constraint failed: slots'))
    throw new BookingError('다른 예약과 겹치는 구간이 있습니다. 일정을 다시 확인해 주세요.', 409)
  throw error
}

export async function hold(
  db: D1Database,
  owner: string,
  input: Checkout,
  lines: Line[],
  demo: boolean,
  now: number,
) {
  const amount = totals(lines).total
  if (amount !== input.amount) throw new BookingError('결제 금액이 변경되었습니다. 다시 확인해 주세요.', 409)
  const id = 'LC' + uid().slice(0, 21)
  const expires = Math.min(now + 600000, ...lines.map(starts))
  const payload = JSON.stringify(lines)
  // D1 batch rolls back the order and ALL slots on a single primary-key conflict.
  try {
    await db.batch([
      expire(db, now),
      db
        .prepare(
          `INSERT INTO orders(id,owner,status,created,expires,lines,amount,contact,mobile,proof,invoice,quote_id,demo)
        VALUES(?,?,'held',?,?,?,?,?,?,?,?,?,?)`,
        )
        .bind(
          id,
          owner,
          now,
          expires,
          payload,
          amount,
          input.contact,
          input.mobile,
          input.proof,
          input.invoice ? JSON.stringify(input.invoice) : null,
          input.quoteId ?? null,
          +demo,
        ),
      db
        .prepare(
          `INSERT INTO slots(day,room,period,order_id)
        SELECT value->>'day',value->>'room',value->>'period',? FROM json_each(?)`,
        )
        .bind(id, payload),
    ])
  } catch (error) {
    conflict(error)
  }
  return { id, amount, expires }
}
export function publicOrder(row: Row, now = Date.now()): Order {
  return {
    id: row.id,
    created: row.created,
    expires: row.expires,
    amount: row.amount,
    proof: row.proof,
    status: row.status === 'held' && row.expires <= now ? 'expired' : row.status,
    lines: JSON.parse(row.lines),
    receipt: row.receipt,
    jobs: row.jobs,
  }
}
export async function orders(db: D1Database, owner?: string) {
  const where = owner ? 'WHERE owner=?' : ''
  const details = owner ? '' : ",'mode',invoice_mode,'approval',nts_key,'result',nts_result"
  const query =
    db.prepare(`SELECT *, (SELECT json_group_array(json_object('kind',kind,'state',state${details}))
    FROM jobs WHERE order_id=orders.id) jobList FROM orders ${where} ORDER BY created DESC LIMIT 100`)
  const result = await (owner ? query.bind(owner) : query).all<Row & { jobList: string }>()
  return result.results.map((r) => publicOrder({ ...r, jobs: JSON.parse(r.jobList) }))
}
export async function getOrder(db: D1Database, id: string, owner: string) {
  const row = await db.prepare('SELECT * FROM orders WHERE id=? AND owner=?').bind(id, owner).first<Row>()
  if (!row) throw new BookingError('이 예약을 확인할 수 없습니다.', 404)
  return row
}
