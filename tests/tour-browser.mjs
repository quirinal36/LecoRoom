import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { mkdir, readFile } from 'node:fs/promises'
import { tourSchema } from '../src/mapper/project.ts'

const out = 'test-results/mapper'
await mkdir(out, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 }, hasTouch: true })
  p.setDefaultTimeout(10000)
  const issues = []
  const requests = []
  p.on('pageerror', (e) => issues.push(e.message))
  p.on('request', (r) => requests.push(r.url()))
  const el = (selector) => p.locator(selector)
  const click = (name) => p.getByRole('button', { name, exact: true }).click()
  const snap = (name) => p.screenshot({ path: out + '/' + name + '.png' })
  const store = () => p.evaluate(() => JSON.parse(localStorage.getItem('lecoroom.301.mapper.v6')))
  await p.goto(pathToFileURL('output/301-mapper.html').href)
  await click('집기 배치')
  const before = await store()
  const seat = el('.fe [data-fixture=A01-chair]')
  const b = await seat.boundingBox()
  await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
  await p.mouse.down()
  await p.mouse.move(b.x + 100, b.y + 70, { steps: 5 })
  await p.mouse.up()
  const after = await store()
  const dx = after.furniture[0].x - before.furniture[0].x
  assert.ok(dx > 1)
  for (let i = 0; i < 4; i++) assert.ok(Math.abs(after.furniture[i].x - before.furniture[i].x - dx) < 1e-6)
  assert.deepEqual(after.cameras, before.cameras)
  await click('실행 취소')
  assert.deepEqual((await store()).furniture, before.furniture)
  await snap('furniture')
  // The concierge desk comes in where the first screen puts it, then moves and turns like the rest.
  await click('컨시어지 데스크를 도면에 놓기')
  const desk = async () => (await store()).furniture.find((f) => f.kind === 'counter')
  const placed = await desk()
  assert.equal(
    (await store()).furniture.some((f) => f.id === 'lobby-bench'),
    false,
  )
  assert.equal(await p.getByRole('button', { name: '컨시어지 데스크를 도면에 놓기' }).count(), 0)
  await click('90도 회전')
  await p.getByLabel('회전', { exact: true }).fill('30')
  await p.keyboard.press('Enter')
  assert.equal((await desk()).angle, 30)
  const box = await el('.fe [data-fixture=concierge] > rect').boundingBox()
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await p.mouse.down()
  await p.mouse.move(box.x + box.width / 2 + 20, box.y + box.height / 2 + 60, { steps: 5 })
  await p.mouse.up()
  assert.ok((await desk()).y > placed.y + 0.3)
  await snap('desk')
  while (await desk()) await click('실행 취소')
  assert.deepEqual((await store()).furniture, before.furniture)
  await click('추가')
  await click('90도 회전')
  assert.equal((await store()).furniture.at(-1).angle, 90)
  await click('복제')
  assert.equal((await store()).furniture.length, before.furniture.length + 8)
  await click('삭제')
  assert.equal((await store()).furniture.length, before.furniture.length + 4)
  assert.equal(await p.getByRole('button', { name: '삭제', exact: true }).isDisabled(), true)
  await p.getByLabel('배치 목록', { exact: true }).selectOption((await store()).furniture.at(-1).id)
  await click('삭제')
  await p.getByLabel('배치 목록', { exact: true }).selectOption('A01-pc')
  await p.getByLabel('집기 이름', { exact: true }).fill('비공개 테스트 PC')
  await p.getByLabel('방문자에게 이 집기 표시').uncheck()
  await p.getByLabel('소개 사진', { exact: true }).setInputFiles(out + '/furniture.png')
  await el('.fe-photo img').waitFor()
  await p.reload()
  await click('집기 배치')
  const backup = await store()
  assert.match(backup.furniture[2].image, /^data:image\//)
  const download = p.waitForEvent('download')
  await click('공개용 내보내기')
  const file = await download
  assert.equal(file.suggestedFilename(), '301-tour.json')
  const content = await readFile(await file.path(), 'utf8')
  assert.doesNotMatch(content, /비공개 테스트|data:image|cameras|room_imgs/)
  const data = tourSchema.parse(JSON.parse(content))
  assert.equal(data.furniture.length, before.furniture.length - 1)
  await click('방문자 미리보기')
  await el('.vt canvas').waitFor()
  await click('3D 전체')
  assert.match(await el('.vt-panel').innerText(), /PC 14대/)
  await click('투어 닫기')
  // The tour route is drawn on the plan, saved with the project and exported with the tour.
  await click('편집 완료')
  await click('투어 동선')
  const drag = async (selector, dx, dy, alt) => {
    const box = await el(selector).boundingBox()
    const x = box.x + box.width / 2,
      y = box.y + box.height / 2
    if (alt) await p.keyboard.down('Alt')
    await p.mouse.move(x, y)
    await p.mouse.down()
    await p.mouse.move(x + dx, y + dy, { steps: 5 })
    await p.mouse.up()
    if (alt) await p.keyboard.up('Alt')
  }
  await el('[data-stack="3·9"]').waitFor()
  assert.equal((await store()).route, undefined)
  const stops = await el('[data-waypoint]').count()
  await drag('[data-stack="2"]', -20, 12)
  const drawn = (await store()).route
  assert.ok(drawn.length > stops && drawn[1].x < 2)
  await drag('[data-stack="3·9"]', -14, 0, true)
  assert.deepEqual((await store()).route[2], drawn[2])
  assert.ok((await store()).route[8].x < drawn[8].x)
  await click('실행 취소')
  await drag('[data-insert="1"]', -25, 20)
  assert.equal((await store()).route.length, drawn.length + 1)
  assert.match(await el('.re-summary').innerText(), /지점 14개/)
  await p.mouse.click(300, 620)
  assert.match(await el('.re-summary').innerText(), /막힌 구간 1곳/)
  assert.equal(await el('[data-blocked]').count(), 1)
  assert.equal(await p.getByRole('button', { name: '평면도에서 재생' }).isDisabled(), true)
  await p.keyboard.press('Delete')
  await p.getByLabel('지점 목록').selectOption('6')
  await p.getByLabel('이 지점에서 멈춰 둘러보기').check()
  await p.getByLabel('바라볼 방향').fill('200')
  await p.keyboard.press('Enter')
  assert.equal((await store()).route[6].look, 200)
  await click('평면도에서 재생')
  await p.waitForFunction(() => !document.querySelector('.re-play span').textContent.startsWith('0:00'))
  await click('일시정지')
  await snap('route')
  const routed = p.waitForEvent('download')
  await click('공개용 내보내기')
  const published = tourSchema.parse(JSON.parse(await readFile(await (await routed).path(), 'utf8')))
  assert.deepEqual(published.route, (await store()).route)
  await click('방문자 미리보기')
  await el('.vt-guide').waitFor()
  await click('투어 닫기')
  await click('기본 동선으로 되돌리기')
  assert.equal((await store()).route, undefined)
  // Earlier local image requests belong to the private editor.
  requests.length = 0
  const standalone = await readFile('output/301-tour.html', 'utf8')
  assert.doesNotMatch(standalone, /room_imgs|301-cameras\.json/)
  await p.goto(pathToFileURL('output/301-tour.html').href)
  await el('.vt canvas').waitFor()
  const verifyNoPlan = async (page) => {
    assert.equal(await page.locator('.vt-plan,.vt-mini,[aria-label="집기 평면도"]').count(), 0)
    assert.doesNotMatch(await page.locator('.vt').innerText(), /평면도/)
  }
  await verifyNoPlan(p)
  assert.equal(await el('.vt-tabs [aria-pressed=true]').innerText(), '직접 걷기')
  assert.equal(await el('.vt-location').textContent(), '로비')
  await click('자동 투어 일시정지')
  const progress = () => el('.vt-guide span').getAttribute('style')
  const paused = await progress()
  await p.waitForTimeout(240)
  assert.equal(await progress(), paused)
  await click('자동 투어 계속하기')
  await p.waitForTimeout(350)
  assert.notEqual(await progress(), paused)
  await p.keyboard.press('ArrowRight')
  assert.equal(await el('.vt-guide').innerText(), '자동 투어 시작')
  await click('자동 투어 시작')
  await el('.vt canvas').click({ position: { x: 85, y: 175 } })
  assert.equal(await el('.vt-guide').innerText(), '자동 투어 시작')
  await click('3D 전체')
  await snap('tour-desktop')
  // A chair in the 3D overview. Hit-test the mesh, independent of the SVG plan.
  const bounds = await el('.vt canvas').boundingBox()
  for (const [x, y] of [
    [0.56, 0.25],
    [0.59, 0.28],
    [0.61, 0.37],
    [0.59, 0.64],
    [0.52, 0.5],
  ]) {
    await p.mouse.click(bounds.x + bounds.width * x, bounds.y + bounds.height * y)
    if (await el('.vt-detail').count()) break
  }
  assert.equal(await el('.vt-detail').count(), 1)
  await click('A실')
  await el('.vt-row').filter({ hasText: 'A01 의자' }).locator('summary').click()
  await click('A01 의자')
  await click('이 자리에서 보기')
  await el('.vt-rise').waitFor()
  await snap('tour-seat')
  await click('다음 자리')
  assert.equal(await el('.vt-title').innerText(), 'A02 의자')
  await click('이전 자리')
  assert.equal(await el('.vt-title').innerText(), 'A01 의자')
  await click('일어서기')
  await click('B실')
  assert.match(await el('.vt-title').innerText(), /12명/)
  const start = await el('.vt canvas').screenshot()
  await p.keyboard.down('ArrowRight')
  await p.waitForTimeout(250)
  await p.keyboard.up('ArrowRight')
  assert.notDeepEqual(await el('.vt canvas').screenshot(), start)
  await snap('tour-walk')
  await p.setViewportSize({ width: 390, height: 844 })
  await click('3D 전체')
  await el('.vt-areas').getByText('A실', { exact: true }).tap()
  await el('.vt-location').waitFor()
  await verifyNoPlan(p)
  await el('.vt-guide').tap()
  await el('.vt-pad button').first().tap()
  assert.equal(await el('.vt-guide').innerText(), '자동 투어 시작')
  await snap('tour-mobile')
  assert.equal(
    requests.some((url) => url.startsWith('http')),
    false,
  )
  const fallback = await browser.newPage()
  await fallback.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (key, ...args) {
      return key === 'webgl2' ? null : get.call(this, key, ...args)
    }
  })
  await fallback.goto(pathToFileURL('output/301-tour.html').href)
  await fallback.locator('.vt-fallback').waitFor()
  await verifyNoPlan(fallback)
  await fallback.getByRole('button', { name: 'B실', exact: true }).click()
  await fallback
    .locator('.vt-row')
    .filter({ hasText: 'B01 PC' })
    .filter({ hasText: '12대' })
    .locator('summary')
    .click()
  await fallback.getByRole('button', { name: 'B01 PC', exact: true }).click()
  assert.match(await fallback.locator('.vt-detail').innerText(), /AMD 3400/)
  await fallback.close()

  if (process.argv.includes('--booking')) {
    const base = 'http://127.0.0.1:8787'
    await p.setViewportSize({ width: 1440, height: 900 })
    await p.goto(base)
    await el('.board').waitFor()
    // The first screen is the tour itself, waiting in the lobby with the guide and its chat.
    await el('.vt-embed .vt-world canvas').waitFor()
    assert.equal(await el('.vt-guide, .vt-areas, .vt-pad, .vt-tip').count(), 0)
    assert.equal(await el('.vt-location').textContent(), '로비')
    await p.waitForFunction(() => !document.querySelector('.loader'))
    const chat = p.getByLabel('레코에게 메시지 보내기')
    await el('.vt-say').click()
    assert.equal(await chat.evaluate((input) => input === document.activeElement), true)
    // Letters typed to the guide are not walking keys.
    await chat.fill('was A실 보여줘')
    await chat.press('Enter')
    await p.waitForFunction(() => document.querySelector('.vt-location')?.textContent === 'A실')
    await el('.chatLog').getByText('A실로 안내할게요').waitFor()
    await chat.fill('내일 이브닝')
    await chat.press('Enter')
    await el('.chatCart').waitFor()
    assert.equal(JSON.parse(await p.evaluate(() => sessionStorage.getItem('cart'))).length, 1)
    await p.getByRole('button', { name: '선택 비우기' }).click()
    await p.waitForFunction(() => sessionStorage.getItem('cart') === '[]')
    await el('#room-A .slot:enabled').last().click()
    const cart = () => p.evaluate(() => sessionStorage.getItem('cart'))
    const original = await cart()
    const day = await el('.slots .date').innerText()
    assert.ok(original)
    // The tour with all its controls opens by its address; operators have a menu entry for it.
    await p.goto(base + '/?full#tour')
    await el('.vt-guide').waitFor()
    await verifyNoPlan(p)
    const expected = ['로비', '복도', 'A실', '복도', 'B실', 'B실 · 투어 완료']
    for (const name of expected)
      await p.waitForFunction(
        (label) => document.querySelector('.vt-location')?.textContent === label,
        name,
        { timeout: 30000 },
      )
    await snap('tour-finish')
    const finish = await el('.vt canvas').screenshot()
    await p.waitForTimeout(350)
    assert.deepEqual(await el('.vt canvas').screenshot(), finish)
    await click('투어 다시 보기')
    assert.equal(await el('.vt-location').textContent(), '로비')
    await click('B실')
    assert.equal(await el('.vt-admin').count(), 0)
    assert.equal(await p.getByRole('button', { name: 'B실 예약 일정 보기' }).count(), 0)
    await click('A실')
    await click('A실 예약 일정 보기')
    await el('#room-A:focus').waitFor()
    assert.equal(await el('.slots .date').innerText(), day)
    assert.equal(await cart(), original)
    await click('로그인')
    await click('로컬 테스트 로그인')
    await p.getByRole('button', { name: '내 계정' }).waitFor()
    await click('3D 투어 관리')
    await el('.vt-admin input').setInputFiles({
      name: '301-tour.json',
      mimeType: 'application/json',
      buffer: Buffer.from(content),
    })
    await p.getByText('이 배치로 공개 투어 교체').waitFor()
    await click('3D 전체')
    assert.match(await el('.vt-panel').innerText(), /PC 14대/)
    await click('미리보기 취소')
    await click('투어 닫기')
    assert.ok(!requests.some((url) => url.includes('room_imgs') || url.endsWith('/admin/tour')))
  }
  assert.deepEqual(issues, [])
  console.log(
    'PASS group editing, route drawing, private export, WebGL picking, seat view, walk controls, mobile and WebGL fallback' +
      (process.argv.includes('--booking') ? ', booking return and admin preview' : ''),
  )
} finally {
  await browser.close()
}
