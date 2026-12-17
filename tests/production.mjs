import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// Run the actual dry-run bundle and D1 migrations in memory. No outbound requests.
const origin = 'https://room.letscoding.kr'
let confirms = 0,
  delayedPayment,
  lookups = 0,
  cookie = ''
const transfers = new Map()
const drafts = []
let nts = 0
let dropDraftReply = false
const approval = '000123456789012345678901'
const cookies = (r) =>
  r.headers
    .getSetCookie()
    .map((s) => s.split(';')[0])
    .join('; ')
const mf = new Miniflare(
  convertV4MiniflareOptions({
    cf: false,
    workers: [
      {
        name: 'room',
        compatibilityDate: '2026-11-01',
        compatibilityFlags: ['nodejs_compat'],
        modules: true,
        scriptPath: '.wrangler/check/index.js',
        d1Databases: ['DB'],
        bindings: {
          SITE_URL: origin,
          LOCAL_DEMO: 'true',
          BETTER_AUTH_SECRET: crypto.randomUUID() + crypto.randomUUID(),
          KAKAO_CLIENT_ID: 'local-kakao',
          KAKAO_CLIENT_SECRET: 'local-secret',
          GOOGLE_CLIENT_ID: 'local-google',
          GOOGLE_CLIENT_SECRET: 'local-secret',
          TOSS_CLIENT_KEY: 'test_gck_fake',
          TOSS_SECRET_KEY: 'test_gsk_fake',
          BAROBILL_MODE: 'test-draft',
          BAROBILL_CERT_KEY: 'mock-not-a-key',
          BAROBILL_CORP_NUM: '3778604119',
          BAROBILL_USER_ID: 'test',
          BAROBILL_CEO: '대표',
          BAROBILL_ADDR: '테스트 주소',
          BAROBILL_CONTACT: '담당자',
          BAROBILL_EMAIL: 'supplier@example.invalid',
          BAROBILL_TEST_EMAIL: 'internal@example.invalid',
        },
        outboundService: async (req) => {
          const url = new URL(req.url)
          if (url.hostname === 'kauth.kakao.com' && url.pathname === '/oauth/token')
            return Response.json({
              token_type: 'bearer',
              access_token: 'fake-local-access',
              expires_in: 3600,
            })
          if (url.hostname === 'kapi.kakao.com' && url.pathname === '/v2/user/me')
            return Response.json({
              id: 1234567890,
              kakao_account: { profile: { nickname: '테스트회원' } },
            })
          if (url.hostname === 'api.tosspayments.com' && url.pathname === '/v1/payments/confirm') {
            const p = await req.json()
            confirms++
            assert.equal(req.headers.get('Idempotency-Key'), 'confirm-' + p.orderId)
            if (p.paymentKey === 'decline')
              return Response.json({ code: 'REJECT_CARD_PAYMENT' }, { status: 403 })
            const paid = { ...p, totalAmount: p.amount, method: '카드', status: 'DONE' }
            if (p.paymentKey.startsWith('transfer-')) {
              paid.method = '계좌이체'
              transfers.set(p.paymentKey, paid)
            }
            if (p.paymentKey === 'delayed_payment') {
              delayedPayment = paid
              return Response.json({ code: 'UNKNOWN_ERROR' }, { status: 503 })
            }
            return Response.json(paid)
          }
          if (url.hostname === 'api.tosspayments.com' && url.pathname === '/v1/payments/delayed_payment') {
            assert.equal(req.method, 'GET')
            lookups++
            return Response.json(delayedPayment)
          }
          if (url.hostname === 'api.tosspayments.com' && url.pathname.startsWith('/v1/payments/transfer-')) {
            return Response.json(transfers.get(url.pathname.split('/').at(-1)))
          }
          if (url.hostname === 'testws.baroservice.com' && url.pathname === '/TI.asmx') {
            const xml = await req.text()
            const response = (name, value) =>
              new Response(
                `<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><${name}Response xmlns="http://ws.baroservice.com/"><${name}Result>${value}</${name}Result></${name}Response></soap:Body></soap:Envelope>`,
              )
            if (xml.includes('<RegistTaxInvoiceEX ')) {
              drafts.push(xml)
              assert.equal(req.headers.get('SOAPAction'), '"http://ws.baroservice.com/RegistTaxInvoiceEX"')
              if (dropDraftReply) return new Response('ambiguous', { status: 503 })
              return response('RegistTaxInvoiceEX', 1)
            }
            if (xml.includes('<GetTaxInvoiceStateEX ')) {
              const key = xml.match(/<MgtKey>([^<]+)<\/MgtKey>/)[1]
              return response(
                'GetTaxInvoiceStateEX',
                `<MgtKey>${key}</MgtKey><BarobillState>${nts ? 3014 : 1000}</BarobillState><NTSSendState>${nts}</NTSSendState><NTSSendKey>${nts === 4 ? approval : ''}</NTSSendKey>`,
              )
            }
          }
          throw Error('Unexpected network request ' + url.hostname)
        },
      },
    ],
  }),
)
const post = (path, body, sender = origin) =>
  mf.dispatchFetch(origin + '/api' + path, {
    method: 'POST',
    headers: { Origin: sender, 'Content-Type': 'application/json', cookie },
    body: JSON.stringify(body),
  })
try {
  const db = await mf.getD1Database('DB')
  for (const file of [
    '0001_auth',
    '0002_booking',
    '0003_tour',
    '0004_reminders',
    '0005_ai_usage',
    '0006_barobill',
  ]) {
    const sql = readFileSync('migrations/' + file + '.sql', 'utf8').replace(/^--.*$/gm, '')
    const statements = sql
      .split(/;(?=\s*(?:CREATE|INSERT|DROP|ALTER|$))/)
      .map((s) => s.trim())
      .filter(Boolean)
    await db.batch(statements.map((s) => db.prepare(s)))
  }
  const data = await (await mf.dispatchFetch(origin + '/api/snapshot')).json()
  assert.equal(data.demo, false)
  assert.equal(data.paymentKey, 'test_gck_fake')
  assert.equal(await (await mf.dispatchFetch(origin + '/api/tour')).json(), null)
  assert.equal((await post('/admin/tour', {})).status, 401)
  assert.equal((await post('/admin/barobill/check', {})).status, 401)
  assert.equal((await post('/local-login', {})).status, 404)
  assert.equal((await post('/orders', {})).status, 401)
  assert.equal((await post('/quotes', {}, 'https://example.org')).status, 403)
  for (const [provider, host] of [
    ['google', 'accounts.google.com'],
    ['kakao', 'kauth.kakao.com'],
  ]) {
    const res = await post('/auth/sign-in/social', { provider, callbackURL: origin + '/resume' })
    const result = await res.json()
    assert.ok(res.ok, JSON.stringify(result))
    const url = new URL(result.url)
    assert.equal(url.hostname, host)
    assert.equal(url.searchParams.get('redirect_uri'), origin + '/api/auth/callback/' + provider)
    assert.ok(url.searchParams.get('state'))
    assert.equal(url.searchParams.get('client_id'), 'local-' + provider)
    if (provider === 'kakao') {
      const callback = new URL(url.searchParams.get('redirect_uri'))
      callback.searchParams.set('code', 'local-simulated-callback')
      callback.searchParams.set('state', url.searchParams.get('state'))
      const redirect = await mf.dispatchFetch(callback.href, {
        headers: { cookie: cookies(res) },
        redirect: 'manual',
      })
      assert.equal(redirect.headers.get('location'), origin + '/resume')
      cookie = cookies(redirect)
    }
    console.log(provider + ' OAuth callback OK')
  }
  // Better Auth logs an expected Invalid callbackURL error for this rejection.
  console.log('Checking that an untrusted redirect is rejected (expected Invalid callbackURL)')
  assert.equal(
    (await post('/auth/sign-in/social', { provider: 'google', callbackURL: 'https://example.org' })).ok,
    false,
  )
  const signedIn = await (await mf.dispatchFetch(origin + '/api/snapshot', { headers: { cookie } })).json()
  assert.equal(signedIn.me?.name, '테스트회원')
  assert.equal(signedIn.me?.admin, false)
  assert.equal((await post('/admin/tour', {})).status, 403)
  assert.equal((await post('/admin/barobill/check', {})).status, 403)
  // Use a separate loopback-only demo session and the in-memory database.
  const local = 'http://127.0.0.1:8787'
  const send = (path, body, session = '') =>
    mf.dispatchFetch(local + '/api/' + path, {
      method: 'POST',
      headers: { Origin: local, 'Content-Type': 'application/json', cookie: session },
      body: JSON.stringify(body),
    })
  const demo = cookies(await send('local-login', {}))
  assert.equal((await (await send('admin/barobill/check', {}, demo)).json()).mode, 'demo')
  const { tsImport } = await import('tsx/esm/api')
  const { initial, publicTour } = await tsImport('../src/mapper/project.ts', import.meta.url)
  const layout = publicTour(initial)
  assert.equal((await send('admin/tour', initial, demo)).status, 400)
  assert.equal((await send('admin/tour', { ...layout, cameras: [] }, demo)).status, 400)
  assert.equal((await send('admin/tour', layout, demo)).status, 200)
  layout.furniture[0].info = '운영자 수정'
  layout.furniture[0].image = 'data:image/png;base64,' + 'A'.repeat(70000)
  assert.equal((await send('admin/tour', layout, demo)).status, 200)
  assert.equal((await send('admin/blocks', layout, demo)).status, 413)
  assert.deepEqual(await (await mf.dispatchFetch(origin + '/api/tour')).json(), layout)
  console.log(
    'PASS visitor read, admin-only tour publication, rejection of private backups and endpoint limits',
  )
  const date = new Date(signedIn.now + 86400000 * 7 + 9 * 3600000)
  const day = date.toISOString().slice(0, 10)
  const amount = [0, 6].includes(date.getUTCDay()) ? 594000 : 660000
  const hold = await post('/orders', {
    items: [{ day, room: 'A', period: 'day', people: 2 }],
    contact: '담당자',
    mobile: '01000000000',
    amount,
    proof: 'card',
    agreed: true,
  })
  assert.equal(hold.status, 201)
  const order = await hold.json()
  const input = { orderId: order.id, paymentKey: 'local_test_payment', amount }
  for (let i = 0; i < 2; i++)
    assert.equal((await (await post('/payments/confirm', input)).json()).status, 'confirmed')
  assert.equal(confirms, 1)
  // Reminders: none on the day of payment or at night, one per order from the next daytime run.
  const worker = await mf.getWorker()
  const today = new Date(signedIn.now + 9 * 3600000).toISOString().slice(0, 10)
  const run = (hour) => worker.scheduled({ scheduledTime: new Date(today + 'T' + hour + ':00:00+09:00') })
  const jobs = async () =>
    (await db.prepare("SELECT kind,state FROM jobs WHERE kind LIKE 'remind%'").all()).results
  await run(12)
  assert.deepEqual(await jobs(), [])
  await db.prepare('UPDATE orders SET paid_at=paid_at-86400000').run()
  await run(21)
  assert.deepEqual(await jobs(), [])
  for (let i = 0; i < 2; i++) await run(12)
  assert.deepEqual(await jobs(), [{ kind: 'remind7', state: 'test' }])
  console.log('PASS reminder is queued once, in the daytime, 7 days before use')
  assert.equal((await post('/orders/' + order.id + '/abandon', {})).status, 409)
  assert.equal((await db.prepare('SELECT status FROM orders').first()).status, 'confirmed')
  assert.equal((await (await post('/orders/' + order.id + '/cancel', {})).json()).status, 'cancel_requested')
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM slots').first()).n, 1)
  console.log('PASS simulated Kakao session, simulated Toss approval, replay and cancellation review')
  const evening = {
    items: [{ day, room: 'A', period: 'evening' }],
    contact: '담당자',
    mobile: '01000000000',
    amount: amount / 2,
    proof: 'card',
    agreed: true,
  }
  const rejected = await (await post('/orders', evening)).json()
  const refusal = await post('/payments/confirm', {
    orderId: rejected.id,
    paymentKey: 'decline',
    amount: evening.amount,
  })
  assert.equal((await refusal.json()).status, 'failed')
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM slots').first()).n, 1)
  assert.equal(
    (await db.prepare('SELECT COUNT(*) AS n FROM jobs WHERE order_id=?').bind(rejected.id).first()).n,
    0,
  )
  console.log('PASS a declined card frees the slot without sending a booking confirmation')
  const second = await post('/orders', evening)
  assert.equal(second.status, 201)
  const pending = { orderId: (await second.json()).id, paymentKey: 'delayed_payment', amount: amount / 2 }
  assert.equal((await (await post('/payments/confirm', pending)).json()).status, 'confirming')
  assert.equal((await post('/orders/' + pending.orderId + '/abandon', {})).status, 409)
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM slots').first()).n, 2)
  assert.equal((await (await post('/payments/confirm', pending)).json()).status, 'confirmed')
  assert.equal(confirms, 3)
  assert.equal(lookups, 1)
  console.log('PASS pending widget payment recovered by paymentKey without a second approval')
  const reserveInvoice = async (days, key) => {
    const date = new Date(signedIn.now + 86400000 * days + 9 * 3600000)
    const day = date.toISOString().slice(0, 10)
    const amount = [0, 6].includes(date.getUTCDay()) ? 891000 : 990000
    const placed = await post('/orders', {
      ...evening,
      proof: 'invoice',
      amount,
      items: ['day', 'evening'].map((period) => ({ period, room: 'A', day })),
      invoice: {
        company: '대관 & 교육',
        businessNo: '1234567890',
        contact: '테스트',
        ceo: '대표',
        address: '가상 주소',
        phone: '01000000000',
        email: 'customer@example.invalid',
      },
    })
    assert.equal(placed.status, 201)
    const { id } = await placed.json()
    const input = { orderId: id, amount, paymentKey: key }
    for (let i = 0; i < 2; i++)
      assert.equal((await (await post('/payments/confirm', input)).json()).status, 'confirmed')
    return {
      id,
      amount,
      row: () => db.prepare("SELECT * FROM jobs WHERE kind='barobill' AND order_id=?").bind(id).first(),
      tick: (time) => worker.scheduled({ scheduledTime: new Date(day + 'T' + time + ':00+09:00') }),
    }
  }
  const invoice = await reserveInvoice(8, 'transfer-first')
  await invoice.tick('18:00')
  assert.equal((await invoice.row()).state, 'pending')
  assert.equal(drafts.length, 0)
  await invoice.tick('23:00')
  assert.equal(drafts.length, 1)
  assert.equal((await invoice.row()).state, 'draft')
  assert.ok(drafts[0].includes('<MgtNum>' + invoice.id + '</MgtNum>'))
  assert.ok(drafts[0].includes('<TotalAmount>' + invoice.amount + '</TotalAmount>'))
  assert.match(drafts[0], /<IssueTiming>1<\/IssueTiming>/)
  assert.match(drafts[0], /대관 &amp; 교육/)
  assert.match(drafts[0], /internal@example.invalid/)
  assert.doesNotMatch(drafts[0], /customer@example.invalid|RegistAndIssue|ForceIssue/)
  nts = 1
  await invoice.tick('23:05')
  assert.equal((await invoice.row()).state, 'test')
  nts = 4
  await invoice.tick('23:10')
  assert.equal((await invoice.row()).state, 'test_sent')
  assert.equal((await invoice.row()).nts_key, approval)
  const customerOrders = await (
    await mf.dispatchFetch(origin + '/api/orders', { headers: { cookie } })
  ).text()
  assert.doesNotMatch(
    customerOrders,
    /000123456789012345678901|mock-not-a-key|customer@example.invalid|test-draft/,
  )
  assert.match(customerOrders, /test_sent/)
  const blocked = await reserveInvoice(9, 'transfer-receipt')
  transfers.get('transfer-receipt').cashReceipts = [{ receiptKey: 'mock' }]
  await blocked.tick('23:00')
  assert.equal((await blocked.row()).state, 'review')
  assert.equal(drafts.length, 1)
  const legacy = await reserveInvoice(10, 'transfer-legacy')
  await db
    .prepare("UPDATE jobs SET invoice_mode=NULL WHERE kind='barobill' AND order_id=?")
    .bind(legacy.id)
    .run()
  await legacy.tick('23:00')
  assert.equal((await legacy.row()).state, 'review')
  assert.equal(drafts.length, 1)
  const lost = await reserveInvoice(11, 'transfer-lost')
  dropDraftReply = true
  await lost.tick('23:00')
  assert.equal((await lost.row()).state, 'unknown')
  nts = 0
  await lost.tick('23:05')
  assert.equal((await lost.row()).state, 'draft')
  nts = 5
  await lost.tick('23:10')
  assert.equal((await lost.row()).state, 'send_failed')
  assert.equal(drafts.length, 2)
  console.log(
    'PASS one Barobill draft after final slot, internal test email, rechecked transfer, NTS sync and private metadata',
  )
  // Signing out must end the session on the server, not only clear the browser cookie.
  const out = await post('/auth/sign-out', {})
  assert.ok(out.ok)
  assert.match(out.headers.getSetCookie().join('\n'), /session_token=;/)
  assert.equal(
    (await (await mf.dispatchFetch(origin + '/api/snapshot', { headers: { cookie } })).json()).me,
    null,
  )
  assert.equal((await mf.dispatchFetch(origin + '/api/orders', { headers: { cookie } })).status, 401)
  console.log('PASS sign-out invalidates the session')
  console.log('PASS production origin, auth schema, callbacks, blocked demo and foreign redirects')
} finally {
  await mf.dispose()
}
