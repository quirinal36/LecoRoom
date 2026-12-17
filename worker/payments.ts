import { BookingError, type Order } from '../src/lib/booking'
import type { Env } from './env'
import { getOrder, publicOrder, type Row } from './store'
import { invoiceSchedule } from './barobill'

type Payment = {
  paymentKey: string
  orderId: string
  status: string
  totalAmount: number
  balanceAmount?: number
  method: string
  receipt?: { url: string }
  cashReceipt?: unknown
  cashReceipts?: unknown[]
}
type Confirmation = { orderId: string; paymentKey: string; amount: number }

// The browser uses widgets for gck/gsk and the per-method payment API for ck/sk.
export function tossMode(env: Env) {
  const pair = /^(test|live)_(g?)ck_/.exec(env.TOSS_CLIENT_KEY ?? '')
  if (!pair || !env.TOSS_SECRET_KEY?.startsWith(pair[1] + '_' + pair[2] + 'sk_')) return null
  return pair[1] as 'test' | 'live'
}
export const tossKey = (env: Env) => (tossMode(env) ? env.TOSS_CLIENT_KEY! : null)

// Only definite refusals release a slot. An already processed payment or a timeout needs a lookup.
const declines = new Set([
  'REJECT_CARD_COMPANY',
  'REJECT_CARD_PAYMENT',
  'REJECT_ACCOUNT_PAYMENT',
  'EXCEED_MAX_PAYMENT_AMOUNT',
  'EXCEED_MAX_ONE_DAY_AMOUNT',
  'NOT_AVAILABLE_BANK',
])

// Both types of secret key support lookup by paymentKey. Widget keys cannot look up an orderId.
async function request(env: Env, input: Confirmation | string): Promise<Payment | null> {
  if (!tossKey(env)) throw new BookingError('결제 설정을 확인해 주세요.', 503)
  const body = typeof input === 'string' ? undefined : input
  try {
    const res = await fetch(
      'https://api.tosspayments.com/v1/payments/' +
        (typeof input === 'string' ? encodeURIComponent(input) : 'confirm'),
      {
        method: body ? 'POST' : 'GET',
        headers: {
          Authorization: 'Basic ' + btoa(env.TOSS_SECRET_KEY + ':'),
          'Content-Type': 'application/json',
          ...(body && { 'Idempotency-Key': 'confirm-' + body.orderId }),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(15000),
      },
    )
    if (res.ok) return await res.json<Payment>()
    if (body && res.status >= 400 && res.status < 500) {
      const { code } = await res.json<{ code: string }>()
      if (declines.has(code)) return { ...body, totalAmount: body.amount, status: 'ABORTED', method: '' }
    }
  } catch {
    /* Ambiguous results must be reconciled before opening slots again. */
  }
  return null
}

function eligible(p: Payment) {
  return (
    p.method === '계좌이체' &&
    !p.cashReceipt &&
    !p.cashReceipts?.length &&
    (p.balanceAmount === undefined || p.balanceAmount === p.totalAmount)
  )
}

export async function invoicePaymentValid(env: Env, order: Row) {
  if (!order.payment_key || order.demo) return false
  const p = await request(env, order.payment_key)
  return (
    !!p &&
    p.status === 'DONE' &&
    p.orderId === order.id &&
    p.paymentKey === order.payment_key &&
    p.totalAmount === order.amount &&
    eligible(p)
  )
}

async function settle(env: Env, order: Row, p: Payment | null): Promise<Order> {
  const db = env.DB
  const current = () => getOrder(db, order.id, order.owner).then((r) => publicOrder(r))
  if (!p || p.orderId !== order.id || p.paymentKey !== order.payment_key || p.totalAmount !== order.amount)
    return current()
  if (['ABORTED', 'EXPIRED', 'CANCELED'].includes(p.status)) {
    await db
      .prepare("UPDATE orders SET status='failed' WHERE id=? AND status='confirming'")
      .bind(order.id)
      .run()
    return current()
  }
  if (p.status !== 'DONE') return current()
  const receipt = p.receipt?.url?.startsWith('https://') ? p.receipt.url : null
  const now = Date.now()
  const job = (kind: string, state: string, mode: string | null = null, due: number | null = null) =>
    db
      .prepare(
        `INSERT OR IGNORE INTO jobs(id,order_id,kind,state,updated,invoice_mode,due_at)
    SELECT ?,id,?,?,?,?,? FROM orders WHERE id=? AND status='confirmed'`,
      )
      .bind(kind + '-' + order.id, kind, order.demo ? 'demo' : state, now, mode, due, order.id)
  const operations = [
    db
      .prepare(
        "UPDATE orders SET status='confirmed', paid_at=?, receipt=? WHERE id=? AND status='confirming' AND payment_key=?",
      )
      .bind(now, receipt, order.id, p.paymentKey),
    job('solapi', 'pending'),
  ]
  if (order.proof === 'invoice') {
    const schedule = eligible(p) ? invoiceSchedule(env, tossMode(env), order) : null
    operations.push(job('barobill', schedule ? 'pending' : 'review', schedule?.mode, schedule?.due))
  }
  await db.batch(operations)
  return current()
}

export async function confirm(env: Env, owner: string, input: Confirmation, demo: boolean) {
  const db = env.DB
  let row = await getOrder(db, input.orderId, owner)
  if (
    !!row.demo !== demo ||
    row.amount !== input.amount ||
    (row.payment_key && row.payment_key !== input.paymentKey)
  )
    throw new BookingError('주문 정보와 결제 정보가 다릅니다.', 409)
  if (row.status === 'confirmed') return publicOrder(row)
  if (row.status === 'confirming') return reconcile(env, row)
  if (demo && input.paymentKey !== 'demo-' + row.id) throw new BookingError('테스트 결제 키를 확인해 주세요.')
  if (!demo && !tossKey(env)) throw new BookingError('결제 설정을 준비 중입니다.', 503)
  const lock = await db
    .prepare(
      `UPDATE orders SET status='confirming',payment_key=?
    WHERE id=? AND owner=? AND status='held' AND expires>? AND
    (SELECT count(*) FROM slots WHERE order_id=orders.id)=json_array_length(lines)`,
    )
    .bind(input.paymentKey, row.id, owner, Date.now())
    .run()
  if (!lock.meta.changes) throw new BookingError('이미 결제 중이거나 예약 시간이 지났습니다.', 409)
  row = { ...row, payment_key: input.paymentKey, status: 'confirming' }
  const result = demo
    ? {
        ...input,
        status: 'DONE',
        totalAmount: row.amount,
        method: row.proof === 'card' ? '카드' : '계좌이체',
      }
    : await request(env, input)
  return settle(env, row, result)
}

export async function reconcile(env: Env, row: Row) {
  if (row.demo || row.status !== 'confirming' || !row.payment_key) return publicOrder(row)
  return settle(env, row, await request(env, row.payment_key))
}
