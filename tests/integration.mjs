// This test runs against the loopback-only Wrangler demo. It never calls a remote provider.
import assert from 'node:assert/strict'

const origin = 'http://127.0.0.1:8787'
function client() {
  const jar = new Map()
  return async function call(path, body, status = 200) {
    const res = await fetch(origin + '/api' + path, {
      method: body === undefined ? 'GET' : 'POST',
      body: JSON.stringify(body),
      headers: {
        origin,
        'Content-Type': 'application/json',
        cookie: [...jar].map(([k, v]) => k + '=' + v).join('; '),
      },
    })
    for (const line of res.headers.getSetCookie()) {
      const [key, value] = line.split(';')[0].split('=')
      jar.set(key, value)
    }
    const data = await res.json()
    if (status) assert.equal(res.status, status, path + ' ' + JSON.stringify(data.error))
    return { status: res.status, data }
  }
}
const a = client(),
  b = client(),
  guest = client()
const v = (await a('/snapshot')).data
assert.equal(v.demo, true, 'Only run against the local test database')
const days = Array.from({ length: 59 }, (_, i) =>
  new Date(v.now + 9 * 3600000 + (60 - i) * 86400000).toISOString().slice(0, 10),
)
const [day, spare] = days.filter(
  (d) => new Date(d).getUTCDay() === 6 && !v.taken.some((k) => k.startsWith(d)),
)
assert.ok(day && spare)
const items = [
  { day, room: 'A', period: 'evening' },
  { day, room: 'A', period: 'day' },
]
const company = {
  company: '기관 테스트',
  businessNo: '123-45-67890',
  contact: '테스트',
  phone: '063-000-0000',
  email: 'buyer@example.invalid',
}
const base = { items, contact: '담당자', mobile: '01000000000', amount: 891000, proof: 'card', agreed: true }
await guest('/orders', base, 401)
await guest('/admin', undefined, 401)
await guest('/quotes', { company, items: [{ ...items[0], period: 'night' }] }, 409)
await guest('/quotes', { company, items: [{ ...items[1], room: 'B', period: 'evening' }] }, 409)
const quote = (await a('/quotes', { company, items }, 201)).data
assert.equal(
  quote.lines.reduce((sum, l) => sum + l.total, 0),
  base.amount,
)
await b('/quotes/' + quote.id, undefined, 404)
assert.deepEqual((await a('/snapshot')).data.taken, v.taken)
await a('/local-login', {})
await b('/local-login', {})
await a('/orders', { ...base, amount: 1 }, 409)
await b('/orders', { ...base, quoteId: quote.id }, 404)
await a('/orders', { ...base, quoteId: quote.id, items: [items[0]], amount: 297000 }, 409)
const contenders = [a, b]
const attempts = await Promise.all(contenders.map((call) => call('/orders', base, 0)))
assert.deepEqual(attempts.map((r) => r.status).sort(), [201, 409])
const i = attempts.findIndex((r) => r.status === 201)
const [winner, other] = [contenders[i], contenders[1 - i]]
const order = attempts[i].data
try {
  const partial = [{ day: spare, room: 'A', period: 'day' }, items[1]]
  await other('/orders', { ...base, items: partial, amount: 1188000 }, 409)
  assert.equal((await guest('/snapshot')).data.taken.includes(spare + '/A/day'), false)
  await other('/orders/' + order.id + '/cancel', {}, 409)
  const payment = { paymentKey: 'demo-' + order.id, orderId: order.id, amount: order.amount }
  await other('/payments/confirm', payment, 404)
  await winner('/payments/confirm', { ...payment, amount: 1 }, 409)
  for (let n = 0; n < 2; n++)
    assert.equal((await winner('/payments/confirm', payment)).data.status, 'confirmed')
  assert.equal((await winner('/orders')).data.find((o) => o.id === order.id).jobs.length, 1)
  assert.equal(
    (await other('/orders')).data.some((o) => o.id === order.id),
    false,
  )
  assert.equal((await guest('/snapshot')).data.taken.filter((s) => s.startsWith(day)).length, 2)
} finally {
  await winner('/orders/' + order.id + '/cancel', {})
}
assert.equal((await guest('/snapshot')).data.taken.filter((s) => s.startsWith(day)).length, 0)
console.log(
  'PASS KST weekend, anonymous quote isolation, auth, amount validation, simultaneous holds, rollback, confirmation replay, ownership and cancellation',
)
