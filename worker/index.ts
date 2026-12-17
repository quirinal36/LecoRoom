import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { z } from 'zod'
import {
  BookingError,
  calculate,
  cancellable,
  inRange,
  open,
  slotKey,
  type Snapshot,
} from '../src/lib/booking'
import { actor, admin, auth, member, providers } from './auth'
import { checkBarobill } from './barobill'
import { uid, type Bindings, type Env } from './env'
import { processJobs, scheduled } from './jobs'
import { models } from './clrouter'
import { ask, usage } from './concierge'
import { works } from './works'
import { confirm, tossKey, tossMode } from './payments'
import { makePDF } from './pdf'
import { getQuote, limit, newQuote, sendQuote } from './quotes'
import { conflict, expire, getOrder, hold, orders, taken } from './store'
import { checkout, confirmation, slot } from './validation'
import { tourSchema } from '../src/mapper/project'
import { maxTourBytes } from '../src/mapper/furniture'

const app = new Hono<Bindings>().basePath('/api')
app.onError((err, c) => {
  if (err instanceof BookingError) return c.json({ error: err.message }, err.status)
  if (err instanceof z.ZodError || err instanceof SyntaxError)
    return c.json({ error: '입력 항목과 형식을 확인해 주세요.' }, 400)
  console.error(c.req.method, err.name)
  return c.json({ error: '처리 중 문제가 발생했습니다. 잠시 후 다시 시도해 주세요.' }, 500)
})
app.use('*', (c, next) =>
  bodyLimit({
    maxSize: c.req.path === '/api/admin/tour' ? maxTourBytes : 64000,
    onError: (c) => c.json({ error: '입력한 정보가 너무 깁니다.' }, 413),
  })(c, next),
)
app.use('*', async (c, next) => {
  const url = new URL(c.req.url)
  const demo = c.env.LOCAL_DEMO === 'true' && ['127.0.0.1', 'localhost'].includes(url.hostname)
  c.set('demo', demo)
  c.header('Cache-Control', 'private, no-store')
  c.header('X-Content-Type-Options', 'nosniff')
  c.header('Referrer-Policy', 'no-referrer')
  if (!demo && url.origin !== c.env.SITE_URL) throw new BookingError('운영 주소를 확인해 주세요.', 403)
  if (
    c.req.method !== 'GET' &&
    (c.req.header('origin') !== url.origin || !c.req.header('content-type')?.startsWith('application/json'))
  )
    throw new BookingError('요청 출처를 확인해 주세요.', 403)
  await next()
})
app.on(['GET', 'POST'], '/auth/*', (c) => {
  if (c.var.demo) throw new BookingError('로컬 테스트 로그인을 이용해 주세요.', 403)
  return auth(c.env).handler(c.req.raw)
})
app.post('/local-login', (c) => {
  if (!c.var.demo) throw new BookingError('사용할 수 없는 기능입니다.', 404)
  const key = getCookie(c, 'leco_device') || uid()
  for (const name of ['leco_device', 'leco_demo'])
    setCookie(c, name, key, { path: '/', httpOnly: true, sameSite: 'Lax' })
  return c.json({ ok: true })
})
app.post('/logout', (c) => {
  deleteCookie(c, 'leco_demo', { path: '/' })
  deleteCookie(c, 'leco_quote', { path: '/' })
  return c.json({ ok: true })
})
// The lounge's works for the monitors in the tour: the same for every visitor, so shared caches keep them.
app.get('/works', async (c) => {
  const list = await works(c.env).catch((err) => (console.error('works', err.message), []))
  c.header('Cache-Control', 'public, max-age=300')
  return c.json(list)
})
app.use('*', async (c, next) => {
  c.set('user', await actor(c))
  await next()
})
app.get('/snapshot', async (c) => {
  const now = Date.now(),
    me = c.var.user
  return c.json({
    now,
    taken: await taken(c.env.DB, now),
    me: me ? { name: me.name, admin: me.admin } : null,
    demo: c.var.demo,
    providers: providers(c.env),
    paymentKey: c.var.demo ? null : tossKey(c.env),
    email: !!(c.env.RESEND_API_KEY && c.env.QUOTE_FROM),
  } satisfies Snapshot)
})

app.get('/tour', async (c) => {
  const row = await c.env.DB.prepare("SELECT content FROM space_tour WHERE room = '301'").first<{
    content: string
  }>()
  return c.json(row ? JSON.parse(row.content) : null)
})
app.post('/admin/tour', async (c) => {
  admin(c)
  const content = tourSchema.parse(await c.req.json())
  await c.env.DB.prepare(
    "INSERT INTO space_tour (room, content, updated_at) VALUES ('301', ?, ?) ON CONFLICT(room) DO UPDATE SET content = excluded.content, updated_at = excluded.updated_at",
  )
    .bind(JSON.stringify(content), Date.now())
    .run()
  return c.json({ ok: true })
})
app.post('/concierge', ask)
app.post('/quotes', newQuote)
app.get('/quotes/:id', async (c) => c.json(await getQuote(c, c.req.param('id'))))
app.get('/quotes/:id/pdf', async (c) => {
  await limit(c, 'pdf', 40)
  const q = await getQuote(c, c.req.param('id'))
  const bytes = await makePDF(c.env, q)
  return new Response(new Uint8Array(bytes), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': 'attachment; filename="' + q.id + '.pdf"',
      'Cache-Control': 'private, no-store',
    },
  })
})
app.post('/quotes/:id/email', sendQuote)
app.post('/orders', async (c) => {
  const user = member(c)
  if (!c.var.demo && !tossKey(c.env)) throw new BookingError('결제 서비스 설정을 준비 중입니다.', 503)
  await limit(c, 'checkout', 15, user.id)
  const input = checkout.parse(await c.req.json())
  const now = Date.now()
  const lines = calculate(input.items, now)
  if (input.quoteId) {
    const q = await getQuote(c, input.quoteId, true)
    if (JSON.stringify(q.lines) !== JSON.stringify(lines))
      throw new BookingError('일정 또는 금액이 변경되어 새 견적이 필요합니다.', 409)
  }
  return c.json(await hold(c.env.DB, user.id, input, lines, c.var.demo, now), 201)
})
app.post('/payments/confirm', async (c) => {
  const owner = member(c).id
  const order = await confirm(c.env, owner, confirmation.parse(await c.req.json()), c.var.demo)
  if (order.status === 'confirmed' && !c.var.demo) c.executionCtx.waitUntil(processJobs(c.env))
  return c.json(order)
})
app.get('/orders', async (c) => c.json(await orders(c.env.DB, member(c).id)))
// The provider's fail URL may only abandon an unpaid hold. A confirmed
// reservation requires a separate, explicit cancellation in My Reservations.
app.post('/orders/:id/abandon', async (c) => {
  const owner = member(c).id
  const id = c.req.param('id')
  const released = await c.env.DB.prepare(
    "UPDATE orders SET status='failed' WHERE id=? AND owner=? AND status='held'",
  )
    .bind(id, owner)
    .run()
  if (!released.meta.changes) {
    const order = await getOrder(c.env.DB, id, owner)
    if (!['expired', 'cancelled', 'failed'].includes(order.status))
      throw new BookingError('이미 승인 요청이 접수되었습니다. 내 예약에서 결제 상태를 확인해 주세요.', 409)
  }
  return c.json({ ok: true })
})
app.post('/orders/:id/cancel', async (c) => {
  const owner = member(c).id
  const paid = await c.env.DB.prepare(
    "SELECT lines FROM orders WHERE id=? AND owner=? AND status='confirmed'",
  )
    .bind(c.req.param('id'), owner)
    .first<{ lines: string }>()
  if (paid && !cancellable(JSON.parse(paid.lines), Date.now()))
    throw new BookingError('이용일 당일부터는 취소와 환불이 불가능합니다.', 409)
  const result = await c.env.DB.prepare(
    `UPDATE orders SET status=CASE WHEN status='held' OR demo=1 THEN 'cancelled'
    ELSE 'cancel_requested' END WHERE id=? AND owner=? AND status IN ('held','confirmed') RETURNING status`,
  )
    .bind(c.req.param('id'), owner)
    .first()
  if (!result) throw new BookingError('취소할 수 없는 상태입니다.', 409)
  return c.json(result)
})
app.get('/admin', async (c) => {
  admin(c)
  const blocks = await c.env.DB.prepare(
    'SELECT day,room,period FROM slots WHERE order_id IS NULL ORDER BY day',
  ).all()
  return c.json({ blocks: blocks.results, orders: await orders(c.env.DB) })
})
app.post('/admin/barobill/check', async (c) => {
  const user = admin(c)
  await limit(c, 'barobill-check', 10, user.id)
  return c.json(await checkBarobill(c.env, tossMode(c.env), c.var.demo))
})
// What the AI guide has cost and how much budget is left; ?models=1 adds the models the key may use.
app.get('/admin/ai', async (c) => {
  admin(c)
  const key = c.env.CLROUTER_API_KEY
  return c.json({
    ...(await usage(c.env, Date.now())),
    models: key && c.req.query('models') ? await models(key, { budgetMs: 10000 }) : undefined,
  })
})
app.post('/admin/blocks', async (c) => {
  const user = admin(c),
    db = c.env.DB
  const { item, blocked } = z.object({ item: slot, blocked: z.boolean() }).parse(await c.req.json())
  if (blocked && (!inRange(item.day, Date.now()) || !open(item)))
    throw new BookingError('운영 중인 구간을 선택해 주세요.')
  try {
    if (blocked)
      await db.batch([
        expire(db, Date.now()),
        db
          .prepare('INSERT INTO slots(day,room,period,blocked_by) VALUES(?,?,?,?)')
          .bind(item.day, item.room, item.period, user.id),
      ])
    else
      await db
        .prepare('DELETE FROM slots WHERE day=? AND room=? AND period=? AND order_id IS NULL')
        .bind(item.day, item.room, item.period)
        .run()
  } catch (error) {
    conflict(error)
  }
  return c.json({ key: slotKey(item), blocked })
})
app.notFound((c) => c.json({ error: '요청 경로를 확인해 주세요.' }, 404))

// The built scripts and pictures. One that is not there gets a 404, not the page: a visitor's page
// from before a deploy asks for files the deploy removed, and the page itself instead of a script
// would leave it blank without saying why.
async function asset(req: Request, env: Env) {
  const res = await env.ASSETS.fetch(req)
  if (res.ok && res.headers.get('content-type')?.includes('text/html'))
    return new Response('Not found', {
      status: 404,
      headers: { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' },
    })
  return res
}

export default {
  fetch(req: Request, env: Env, ctx: ExecutionContext) {
    if (new URL(req.url).pathname.startsWith('/assets/')) return asset(req, env)
    return app.fetch(req, env, ctx)
  },
  scheduled(event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(scheduled(env, event.scheduledTime))
  },
}
