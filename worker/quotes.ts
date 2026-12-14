import { getCookie, setCookie } from 'hono/cookie'
import { Buffer } from 'node:buffer'
import { BookingError, calculate, kstDay, subject, totals, won, type Quote } from '../src/lib/booking'
import { hash, uid, type Ctx } from './env'
import { makePDF } from './pdf'
import { quotation } from './validation'
import { taken } from './store'

export async function limit(
  c: Ctx,
  action: string,
  max: number,
  key = c.req.header('cf-connecting-ip') ?? 'local',
) {
  if (c.var.demo) return
  const bucket = Math.floor(Date.now() / 3600000)
  const id = await hash(action + ':' + bucket + ':' + key)
  const count = await c.env.DB.prepare(
    'INSERT INTO limits VALUES(?,1,?) ON CONFLICT(id) DO UPDATE SET hits=hits+1 RETURNING hits',
  )
    .bind(id, (bucket + 1) * 3600000)
    .first<number>('hits')
  if (!count || count > max) throw new BookingError('요청이 많습니다. 잠시 뒤 다시 시도해 주세요.', 429)
}

export async function newQuote(c: Ctx) {
  await limit(c, 'quote', 30)
  const { items, company } = quotation.parse(await c.req.json())
  const now = Date.now()
  const q: Quote = {
    id: 'Q-' + kstDay(now).replaceAll('-', '') + '-' + uid().slice(0, 12).toUpperCase(),
    created: now,
    company,
    lines: calculate(items, now, await taken(c.env.DB, now)),
    demo: c.var.demo,
  }
  const token = getCookie(c, 'leco_quote') || uid()
  if (!c.var.user)
    setCookie(c, 'leco_quote', token, {
      path: '/',
      httpOnly: true,
      secure: !c.var.demo,
      sameSite: 'Lax',
      maxAge: 86400,
    })
  await c.env.DB.prepare('INSERT INTO quotes(id,created,owner,guest_hash,snapshot) VALUES(?,?,?,?,?)')
    .bind(q.id, now, c.var.user?.id ?? null, c.var.user ? null : await hash(token), JSON.stringify(q))
    .run()
  return c.json(q, 201)
}

export async function getQuote(c: Ctx, id: string, claim = false): Promise<Quote> {
  const token = getCookie(c, 'leco_quote')
  const args = [id, c.var.user?.id ?? null, token ? await hash(token) : null, Date.now() - 86400000]
  const where = ' WHERE id=? AND (owner=? OR (owner IS NULL AND guest_hash=? AND created>?))'
  const data =
    claim && c.var.user
      ? await c.env.DB.prepare('UPDATE quotes SET owner=?,guest_hash=NULL' + where + ' RETURNING snapshot')
          .bind(c.var.user.id, ...args)
          .first<string>('snapshot')
      : await c.env.DB.prepare('SELECT snapshot FROM quotes' + where)
          .bind(...args)
          .first<string>('snapshot')
  if (!data) throw new BookingError('조회할 수 없는 견적서입니다. 다시 작성해 주세요.', 404)
  return JSON.parse(data)
}

export async function sendQuote(c: Ctx) {
  const q = await getQuote(c, c.req.param('id')!)
  if (!c.var.demo && !(c.env.RESEND_API_KEY && c.env.QUOTE_FROM))
    throw new BookingError('발신 주소 설정이 필요합니다.', 503)
  await limit(c, 'email', 10)
  await limit(c, 'recipient', 5, q.company.email.toLowerCase())
  const db = c.env.DB
  const pending = await db
    .prepare(
      "UPDATE quotes SET mail_state='sending' WHERE id=? AND (mail_state IS NULL OR mail_state='failed')",
    )
    .bind(q.id)
    .run()
  if (!pending.meta.changes) throw new BookingError('이미 접수했거나 전송 확인 중인 견적서입니다.', 409)
  let state = 'failed',
    ref: string | null = null
  try {
    const pdf = await makePDF(c.env, q)
    if (c.var.demo) {
      state = 'demo'
      return c.json({ state })
    }
    state = 'review'
    const result = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + c.env.RESEND_API_KEY,
        'Content-Type': 'application/json',
        'Idempotency-Key': q.id,
      },
      body: JSON.stringify({
        from: c.env.QUOTE_FROM,
        to: [q.company.email],
        subject: subject(q),
        text:
          '요청하신 렛츠코딩라운지 AI 실습실 견적서를 첨부합니다.\n견적금액 ' +
          won(totals(q.lines).total) +
          ' (부가세 포함)\n결제 후 예약이 확정됩니다.\n' +
          c.env.SITE_URL,
        attachments: [{ filename: q.id + '.pdf', content: Buffer.from(pdf).toString('base64') }],
      }),
      signal: AbortSignal.timeout(12000),
    })
    if (!result.ok) {
      if (result.status < 500) state = 'failed'
      throw new Error()
    }
    ref = (await result.json<{ id: string }>()).id
    if (!ref) throw new Error()
    state = 'accepted'
    return c.json({ state })
  } catch {
    throw new BookingError(
      state === 'failed' ? '전송하지 못했습니다. 다시 시도해 주세요.' : '전송 결과 확인이 필요합니다.',
      502,
    )
  } finally {
    await db.prepare('UPDATE quotes SET mail_state=?,mail_ref=? WHERE id=?').bind(state, ref, q.id).run()
  }
}
