import assert from 'node:assert/strict'

// Read-only checks of the deployed app. Do not create a customer or reserve a slot.
const origin = 'https://room.letscoding.kr'
async function check(path, status = 200) {
  const res = await fetch(new URL(path, origin), {
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
    headers: { 'Cache-Control': 'no-cache' },
  })
  assert.equal(res.status, status, path)
  console.log(res.status, path)
  return res
}

const html = await (await check('/')).text()
assert.match(html, /<title>렛츠코딩 공간대여 \| AI 실습실 대관 예약<\/title>/)
const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+\.(js|css))"/g)]
assert.deepEqual(new Set(assets.map(([, , kind]) => kind)), new Set(['js', 'css']))
for (const [, path, kind] of assets) {
  const response = await check(path)
  assert.match(response.headers.get('Content-Type') || '', kind === 'js' ? /javascript/ : /text\/css/)
  await response.body.cancel()
}
const snapshot = await (await check('/api/snapshot')).json()
assert.equal(snapshot.demo, false)
assert.equal(snapshot.me, null)
assert.ok(Array.isArray(snapshot.taken))
await check('/api/orders', 401)
console.log('PASS production website, assets, database, demo disabled, sign-in required')
