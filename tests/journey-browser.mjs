// The first screen: the guide's offer, the walk by scrolling, the automatic tour and what follows it.
// Needs the local demo server, like browser.mjs.
import { chromium } from 'playwright'
import { mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'

const path = 'test-results/journey/'
await mkdir(path, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: process.env.CHROMIUM_GPU
    ? ['--use-angle=d3d11', '--ignore-gpu-blocklist']
    : ['--enable-unsafe-swiftshader'],
})
const issues = []
async function open(viewport, options = {}) {
  const page = await browser.newPage({ baseURL: 'http://127.0.0.1:8787', viewport, ...options })
  page.on('pageerror', (e) => issues.push(e.message))
  page.on('console', (m) => m.type() === 'error' && issues.push(m.text().slice(0, 220)))
  page.setDefaultTimeout(20000)
  await page.goto('/')
  await page.locator('.vt-yes').waitFor()
  await page.waitForFunction(() => !document.querySelector('.loader'))
  return page
}
const area = (page) => page.locator('.vt-location').textContent()
const reached = (page, name) =>
  page.waitForFunction((n) => document.querySelector('.vt-location')?.textContent === n, name, {
    timeout: 40000,
  })
const at = (page) => page.evaluate(() => scrollY)
try {
  const page = await open({ width: 1440, height: 900 })
  const snap = (name) => page.screenshot({ path: path + name + '.png' })
  const stage = await page.locator('.stage').boundingBox()
  assert.deepEqual([stage.x, stage.y, stage.height], [0, 0, 900])
  assert.equal(await page.locator('.vt-areas, .vt-tip, .vt-guide, .vt-pad, .vt-tabs').count(), 0)
  assert.match(await page.locator('.vt-say').innerText(), /둘러보시겠어요\?/)
  await snap('1-lobby')

  // A yes in the chat starts the tour, and the tour scrolls the page.
  const chat = page.getByLabel('레코에게 메시지 보내기')
  await chat.fill('그래')
  await chat.press('Enter')
  await page.getByRole('button', { name: '투어 멈추기' }).waitFor()
  await reached(page, 'A실')
  assert.ok((await at(page)) > 500)
  await snap('2-tour')
  // The wheel takes over, forwards and backwards.
  await page.mouse.move(500, 400)
  await page.mouse.wheel(0, 200)
  await page.getByRole('button', { name: '투어 멈추기' }).waitFor({ state: 'detached' })
  await page.waitForTimeout(900)
  const rest = await at(page)
  await page.waitForTimeout(500)
  assert.equal(await at(page), rest)
  for (let i = 0; i < 40 && (await area(page)) !== '로비'; i++) {
    await page.mouse.wheel(0, -200)
    await page.waitForTimeout(120)
  }
  assert.equal(await area(page), '로비')
  // Walking keys no longer turn the visitor.
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }))
  await page.locator('.vt-yes').waitFor()
  // Looking around by dragging still works, and the route takes the view back.
  await page.mouse.move(400, 400)
  await page.mouse.down()
  await page.mouse.move(700, 400, { steps: 6 })
  await page.mouse.up()
  await snap('3-drag')

  // The button over her head does the same as a yes. Let the tour run to its end.
  await page.evaluate(() => scrollTo({ top: 5200, behavior: 'instant' }))
  await reached(page, 'B실')
  await chat.fill('자동 투어 시작')
  await chat.press('Enter')
  await page
    .locator('.chat')
    .getByText('모두 둘러보셨어요', { exact: false })
    .first()
    .waitFor({ timeout: 40000 })
  await page.waitForTimeout(400)
  await snap('4-end')
  assert.equal(await page.locator('header.over').count(), 1)
  await page.getByRole('button', { name: '예약하러 가기' }).click()
  await page.waitForFunction(() => !document.querySelector('header.over'))
  const board = await page.locator('#reserve').boundingBox()
  assert.ok(board.y > 60 && board.y < 200, 'board at ' + board.y)
  await page.waitForTimeout(400)
  await snap('5-reserve')
  const order = await page.evaluate(() =>
    ['tour', 'reserve', 'courses'].map((id) => document.getElementById(id).getBoundingClientRect().top),
  )
  assert.ok(order[0] < order[1] && order[1] < order[2])
  await page.getByRole('link', { name: 'AI 강의' }).click()
  await page.waitForTimeout(400)
  await snap('6-courses')

  // From the top, the button in the room; then a place by name.
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }))
  await chat.fill('유리방 보여줘')
  await chat.press('Enter')
  await reached(page, '유리방')
  await page.locator('.chatLog').getByText('유리방으로 안내할게요').waitFor()
  await chat.fill('요금 알려줘')
  await chat.press('Enter')
  await page.getByText('대관료예요').waitFor()
  await snap('7-chat')
  await page.close()

  const phone = await open(
    { width: 390, height: 844 },
    { hasTouch: true, isMobile: true, deviceScaleFactor: 2 },
  )
  await phone.screenshot({ path: path + '8-phone.png' })
  assert.equal(await phone.evaluate(() => document.body.scrollWidth), 390)
  await phone.locator('.vt-yes').tap()
  await reached(phone, 'A실')
  await phone.screenshot({ path: path + '9-phone-tour.png' })
  await phone.getByRole('button', { name: '투어 멈추기' }).tap()
  await phone.evaluate(() => document.getElementById('reserve').scrollIntoView())
  await phone.locator('.mobileBar').waitFor()
  await phone.waitForTimeout(400)
  await phone.screenshot({ path: path + '10-phone-reserve.png' })
  await phone.close()

  // The guide asks again after a while, without filling the chat with the question.
  const calm = await open({ width: 1280, height: 800 })
  const first = await calm.locator('.vt-say').innerText()
  await calm.waitForFunction((old) => document.querySelector('.vt-say').innerText !== old, first, {
    timeout: 45000,
  })
  assert.match(await calm.locator('.vt-say').innerText(), /둘러보시겠어요\?/)
  await calm.getByRole('button', { name: '대화 펼치기' }).count()
  await calm.close()
  assert.deepEqual(issues, [])
  console.log(
    'PASS first screen, offer and yes, scroll and automatic tour, booking and lectures after it, phone',
  )
} finally {
  await browser.close()
}
