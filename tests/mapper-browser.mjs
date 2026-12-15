import { chromium } from 'playwright'
import { mkdir, readFile, readdir } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { initial, serialize } from '../src/mapper/project.ts'

const out = 'test-results/mapper'
await mkdir(out, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, hasTouch: true })
  page.setDefaultTimeout(6000)
  const issues = []
  page.on('pageerror', (err) => issues.push(err.message))
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) issues.push(r.url())
  })
  page.on('console', (m) => {
    if (m.type() === 'error') issues.push(m.text())
  })
  const el = (selector) => page.locator(selector)
  const button = (name) => page.getByRole('button', { name, exact: true })
  const click = (name) => button(name).click()
  const input = (field) => el('input[name=' + field + ']')
  const value = async (field) => Number(await input(field).inputValue())
  const selected = async () => el('.photos [aria-pressed="true"] b').textContent()
  const screenshot = async (name) => page.screenshot({ path: out + '/' + name + '.png', fullPage: true })
  async function center(selector) {
    const b = await el(selector).boundingBox()
    assert.ok(b, selector)
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
  }
  async function drag(start, end) {
    await page.mouse.move(start.x, start.y)
    await page.mouse.down()
    await page.mouse.move(end.x, end.y, { steps: 7 })
    await page.mouse.up()
  }
  async function change(field, v) {
    await input(field).fill(String(v))
    await input(field).press('Enter')
    assert.equal(await value(field), v)
  }
  const resultPath = out + '/test-mapping.json'
  async function download() {
    const waiting = page.waitForEvent('download')
    await click('내보내기')
    const saved = await waiting
    assert.equal(saved.suggestedFilename(), '301-cameras.json')
    await saved.saveAs(resultPath)
    return JSON.parse(await readFile(resultPath, 'utf8'))
  }
  await page.goto(pathToFileURL('output/301-mapper.html').href)
  await el('.floor-plan').waitFor()
  await page.evaluate(() => document.fonts.ready)
  const photos = (await readdir('room_imgs')).filter((f) => f.endsWith('.jpg')).sort()
  assert.equal(photos.length, 12)
  assert.deepEqual(
    await el('.photos img').evaluateAll((imgs) => imgs.map((i) => (i.naturalWidth ? i.alt : null))),
    photos,
  )
  const seed = await readFile('301-cameras.json', 'utf8').catch(() =>
    readFile('room_imgs/301-cameras.json', 'utf8').catch(() => null),
  )
  if (seed) assert.deepEqual((await download()).cameras, JSON.parse(seed).cameras)
  const original = JSON.parse(serialize(initial))
  // Exercise migration in the isolated Playwright profile, leaving the user's data untouched.
  const v4 = structuredClone(original)
  v4.version = 4
  delete v4.layout.glassPassageSide
  delete v4.layout.glassPassageWidth
  delete v4.layout.glassPassageOffset
  v4.layout.passageWidth = 1.08
  v4.layout.passageOffset = 0.25
  v4.doors.glassDoor = { ...v4.doors.entry, side: 'left', offset: 0.15, width: 0.85 }
  v4.cameras.forEach((c) => (c.confirmed = true))
  await page.evaluate((json) => {
    localStorage.removeItem('lecoroom.301.mapper.v6')
    localStorage.removeItem('lecoroom.301.mapper.v5')
    localStorage.setItem('lecoroom.301.mapper.v4', json)
  }, JSON.stringify(v4))
  await page.reload()
  await el('.structure-panel').waitFor()
  assert.equal(await el('[data-door]').count(), 4)
  assert.equal(await el('[data-door=glassDoor]').count(), 0)
  assert.equal(await el('select[aria-label="유리방 통로가 있는 벽"]').inputValue(), 'top')
  assert.equal(await value('measure-width'), 95)
  assert.equal(await value('measure-x'), 439)
  assert.equal(await el('.door-options').count(), 0)
  const gapHandle = await center('[data-wall=glassPassage] rect:not(.passage-hit)')
  const metre = (await el('.scale').boundingBox()).width
  await drag(gapHandle, { x: gapHandle.x - metre / 2, y: gapHandle.y })
  assert.ok(Math.abs((await value('measure-x')) - 389) < 2)
  await click('실행 취소')
  assert.equal(await value('measure-x'), 439)
  await click('왼쪽에 붙이기')
  assert.equal(await value('measure-x'), 290)
  await click('오른쪽에 붙이기')
  await change('measure-width', 105)
  assert.equal(await value('measure-x'), 429)
  const glassEdit = await download()
  assert.equal(glassEdit.layout.passageWidth, 1.08)
  assert.equal(glassEdit.layout.passageOffset, 0.25)
  assert.equal(glassEdit.layout.glassPassageWidth, 1.05)
  assert.equal(glassEdit.doors.glassDoor, undefined)
  assert.deepEqual(glassEdit.cameras, v4.cameras)
  await page.reload()
  assert.deepEqual(await download(), glassEdit)
  assert.equal(await page.evaluate(() => localStorage.getItem('lecoroom.301.mapper.v4')), JSON.stringify(v4))
  const v3 = structuredClone(v4)
  v3.version = 3
  delete v3.layout.east1
  delete v3.layout.passageWidth
  delete v3.layout.passageOffset
  v3.doors.room1.offset = 2.15
  v3.cameras.forEach((c) => (c.confirmed = true))
  await page.evaluate((json) => {
    localStorage.removeItem('lecoroom.301.mapper.v6')
    localStorage.removeItem('lecoroom.301.mapper.v5')
    localStorage.removeItem('lecoroom.301.mapper.v4')
    localStorage.setItem('lecoroom.301.mapper.v3', json)
  }, JSON.stringify(v3))
  await page.reload()
  await el('.structure-panel').waitFor()
  await el('[data-wall=east1]').click()
  assert.equal(await value('measure-x'), 475)
  assert.equal(await value('measure-width'), 175)
  assert.equal((await download()).doors.room1.offset, 0.4)
  await change('measure-width', 160)
  assert.equal(await value('measure-x'), 490)
  await click('실행 취소')
  const leftWall = await center('[data-wall="east1"]')
  const m = (await el('.scale').boundingBox()).width
  await drag(leftWall, { x: leftWall.x - m * 0.25, y: leftWall.y })
  assert.ok(Math.abs((await value('measure-width')) - 200) < 2)
  await el('[data-wall="west2"]').click()
  assert.equal(await value('measure-x'), 650)
  await click('95 cm · 통로 편집')
  assert.equal(await value('measure-width'), 95)
  const y0 = await value('measure-y')
  const passage = await center('[data-wall="passage"]')
  await drag(passage, { x: passage.x, y: passage.y - m })
  assert.ok(Math.abs((await value('measure-y')) - y0 + 100) < 2)
  await click('위쪽에 붙이기')
  assert.equal(await value('measure-y'), 565)
  await change('measure-width', 110)
  assert.equal(await value('measure-y'), 565)
  await click('아래쪽에 붙이기')
  assert.equal(await value('measure-y'), y0 - 15)
  await page.keyboard.press('ArrowUp')
  const store = await download()
  assert.equal(store.version, 6)
  assert.equal(store.layout.passageOffset, 0.01)
  assert.equal(store.layout.passageWidth, 1.1)
  assert.deepEqual(store.cameras, v3.cameras)
  await page.reload()
  assert.deepEqual(await download(), store)
  assert.equal(await page.evaluate(() => localStorage.getItem('lecoroom.301.mapper.v3')), JSON.stringify(v3))
  const legacy = {
    ...original,
    version: 1,
    showPartitions: true,
    layout: {
      divider: 6.5,
      split: 4.32,
      lobby: 5.6,
      left: 2.85,
      right: 5.44,
      top: 1.55,
      bottom: 3.95,
    },
  }
  delete legacy.doors
  legacy.cameras = legacy.cameras.map((c) => ({ ...c, confirmed: true }))
  legacy.cameras[1].heading = (legacy.cameras[1].heading + 12) % 360
  await page.evaluate((json) => {
    localStorage.removeItem('lecoroom.301.mapper.v6')
    localStorage.removeItem('lecoroom.301.mapper.v5')
    localStorage.removeItem('lecoroom.301.mapper.v4')
    localStorage.removeItem('lecoroom.301.mapper.v3')
    localStorage.removeItem('lecoroom.301.mapper.v2')
    localStorage.setItem('lecoroom.301.mapper.v1', json)
  }, JSON.stringify(legacy))
  await page.reload()
  await el('.structure-panel').waitFor()
  const migrated = await download()
  assert.deepEqual(migrated.cameras, legacy.cameras)
  assert.equal(await el('[data-door]').count(), 4)
  assert.equal(migrated.layout.attached, true)
  assert.equal(await el('[data-wall=right]').count(), 0)
  const target = el('select[aria-label="편집 대상"]')
  await screenshot('attached-glass')
  await el('[data-wall="west2"]').click()
  await change('measure-x', 722)
  await el('[data-wall="west3"]').click()
  assert.equal(await value('measure-x'), 544)
  await change('measure-x', 580)
  const independent = await download()
  assert.equal(independent.layout.west2, 722 / 100)
  assert.equal(independent.layout.right, 5.8)
  assert.deepEqual(independent.cameras, legacy.cameras)
  await click('방 3 벽에 붙음')
  assert.equal(await el('[data-wall=right]').count(), 1)
  await click('분리됨')
  assert.equal(await el('[data-wall=right]').count(), 0)
  await el('[data-wall="north2"]').click()
  await change('measure-y', 520)
  await el('[data-wall="south3"]').click()
  assert.equal(await value('measure-y'), 432)
  await change('measure-y', 450)
  const spaced = await download()
  assert.equal(spaced.layout.north2, 5.2)
  assert.equal(spaced.layout.south3, 4.5)
  await screenshot('hallway')
  await click('벽 맞붙이기')
  assert.equal(await value('measure-y'), 520)
  await click('실행 취소')
  assert.equal(await value('measure-y'), 450)
  // With only 40 cm of lobby-facing partition the door moves to the top.
  assert.equal(spaced.doors.room2.side, 'top')
  await target.selectOption('lobby')
  await change('measure-y', 650)
  await el('[data-door="room2"]').click()
  await el('select[aria-label="방 2 문이 있는 벽"]').selectOption('left')
  const door2 = await center('[data-door="room2"]')
  const scale = (await el('.scale').boundingBox()).width
  const y2 = await value('measure-y')
  await drag(door2, { x: door2.x + scale * 1.9, y: door2.y - (y2 / 100 + 0.475 - 5.2) * scale })
  assert.equal(await el('select[aria-label="방 2 문이 있는 벽"]').inputValue(), 'top')
  await target.selectOption('room3')
  await el('select[aria-label="방 3 문이 있는 벽"]').selectOption('left')
  assert.equal((await value('measure-y')) < 155, true)
  await page.reload()
  assert.equal((await download()).doors.room2.side, 'top')
  await el('input[type=file]').setInputFiles({
    name: 'legacy.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(legacy)),
  })
  await el('.toast').waitFor()
  assert.deepEqual(await download(), migrated)
  await el('[data-wall="glassPassage"]').click()
  for (const [width, height] of [
    [1440, 900],
    [1536, 864],
    [1280, 720],
    [1024, 768],
    [390, 844],
    [360, 740],
  ]) {
    await page.setViewportSize({ width, height })
    await screenshot(String(width))
    assert.equal(await page.evaluate(() => document.body.scrollWidth), width)
    if (width > 840) assert.ok(await el('.inspector').evaluate((e) => e.scrollHeight <= e.clientHeight))
  }
  await el('[data-door="entry"]').tap()
  assert.equal(await el('select[aria-label="편집 대상"]').inputValue(), 'entry')
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.waitForFunction(
    (unit) => Math.abs(document.querySelector('.scale').getBoundingClientRect().width - unit) < 0.1,
    m,
  )
  const base = await value('measure-y')
  const unit = (await el('.scale').boundingBox()).width
  const handle = await center('[data-door="entry"]')
  await drag(handle, { x: handle.x + 15, y: handle.y + unit / 2 })
  const after = await value('measure-y')
  assert.ok(Math.abs(after - base - 50) < 2, JSON.stringify({ base, after, unit, handle }))
  await click('실행 취소')
  assert.equal(await value('measure-y'), base)
  await click('다시 실행')
  assert.equal(await value('measure-y'), after)
  await click('5 cm')
  await page.keyboard.press('ArrowDown')
  assert.equal(await value('measure-y'), after + 5)
  await page.keyboard.press('Shift+ArrowUp')
  assert.equal(await value('measure-y'), after - 5)
  await click('문 폭 증가')
  assert.equal(await value('measure-width'), 105)
  await click('경첩 위')
  await click('열림 안쪽')
  await el('[data-wall="left"]').click()
  await change('measure-x', 277)
  await click('B.jpg 선택')
  await el('[data-wall="glassPassage"]').click()
  await el('select[aria-label="유리방 통로가 있는 벽"]').selectOption('bottom')
  await change('measure-x', 330)
  await screenshot('architecture')
  await click('3D 보기')
  await el('.pin3d.active').waitFor()
  const canvas = await center('.frame canvas')
  await drag(canvas, { x: canvas.x + 70, y: canvas.y + 38 })
  const pin = await center('.pin3d.active')
  await click('통로 왼쪽 X 증가')
  assert.deepEqual(await center('.pin3d.active'), pin)
  await screenshot('doors-3d')
  const beforeWalk = await download()
  await click('카메라 시점')
  await el('.crosshair').waitFor()
  const readWalk = () =>
    el('.walk-readout b').evaluateAll((nodes) => nodes.map((node) => parseFloat(node.textContent)))
  const startPose = await readWalk()
  assert.equal(await selected(), 'B')
  await page.keyboard.down('ArrowUp')
  await page.waitForFunction(
    (x) => parseFloat(document.querySelector('.walk-readout b').textContent) > x + 0.12,
    startPose[0],
  )
  await page.keyboard.up('ArrowUp')
  const movedPose = await readWalk()
  assert.ok(movedPose[0] > startPose[0] && movedPose[1] > startPose[1])
  await page.keyboard.press('ArrowRight')
  assert.ok((await readWalk())[2] > movedPose[2])
  assert.equal(await selected(), 'B')
  await drag(canvas, { x: canvas.x + 100, y: canvas.y + 12 })
  assert.ok((await readWalk())[2] < movedPose[2])
  await page.keyboard.press('Escape')
  assert.deepEqual(await readWalk(), startPose)
  await page.keyboard.press('KeyA')
  assert.notDeepEqual(await readWalk(), startPose)
  await click('B 위치로')
  assert.deepEqual(await readWalk(), startPose)
  await click('C.jpg 선택')
  assert.equal((await readWalk())[2], beforeWalk.cameras[2].heading)
  await page.keyboard.down('ArrowLeft')
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await page.keyboard.up('ArrowLeft')
  const stopped = await readWalk()
  await page.waitForTimeout(130)
  assert.deepEqual(await readWalk(), stopped)
  await page.setViewportSize({ width: 390, height: 844 })
  await button('앞으로 걷기').tap()
  assert.notDeepEqual(await readWalk(), stopped)
  await screenshot('walking-mobile')
  await page.setViewportSize({ width: 1440, height: 900 })
  await click('B.jpg 선택')
  await screenshot('walking')
  assert.deepEqual(await download(), beforeWalk)
  await click('사진 맞추기')
  await page.getByLabel('사진 불투명도').click()
  await drag(canvas, { x: canvas.x - 53, y: canvas.y + 15 })
  await click('통로 폭 감소')
  const revised = await download()
  assert.deepEqual(revised.cameras, migrated.cameras)
  assert.equal(revised.doors.entry.hingeAtEnd, true)
  assert.equal(revised.doors.entry.outward, true)
  assert.equal(revised.layout.glassPassageSide, 'bottom')
  assert.equal(revised.layout.glassPassageWidth, 0.9)
  assert.equal(revised.layout.left, 2.77)
  await page.reload()
  assert.deepEqual(await download(), revised)
  assert.equal(
    await page.evaluate(() => localStorage.getItem('lecoroom.301.mapper.v1')),
    JSON.stringify(legacy),
  )

  const cameraDraft = { ...original, cameras: original.cameras.map((c) => ({ ...c, confirmed: false })) }
  await el('input[type=file]').setInputFiles({
    name: 'draft.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(cameraDraft)),
  })
  await el('.marker').first().waitFor()
  assert.equal(await el('.marker').count(), 12)
  await page.setViewportSize({ width: 390, height: 844 })
  await el('[data-id="B"]').tap()
  assert.equal(await selected(), 'B')
  await page.setViewportSize({ width: 1440, height: 900 })
  await click('A.jpg 선택')
  await click('A.jpg 크게 보기')
  await click('사진 확대')
  await page.keyboard.press('ArrowLeft')
  assert.equal(await selected(), 'M')
  await page.keyboard.press('Escape')
  await click('A.jpg 선택')
  const start = await center('[data-id="A"] .pin')
  const factor = (await el('.scale').boundingBox()).width
  const x = await value('x')
  await drag(start, { x: start.x + factor, y: start.y + factor / 2 })
  assert.equal(await value('x'), Number((x + 1).toFixed(2)))
  await click('실행 취소')
  assert.equal(await value('x'), x)
  await click('다시 실행')
  const a = await center('[data-id="A"] .pin')
  await drag(await center('.bearing .pin'), { x: a.x, y: a.y + 95 })
  assert.ok(Math.abs((await value('heading')) - 180) <= 1)
  await change('height', 1.73)
  await change('hfov', 94)
  await change('pitch', -13)
  await click('확정하고 다음 사진')
  assert.equal(await selected(), 'B')
  await page.reload()
  assert.equal(await selected(), 'B')
  await click('A.jpg 선택')
  assert.equal(await value('height'), 1.73)
  assert.ok(await button('확정 취소').isVisible())
  await click('위치 교환')
  await click('C.jpg')
  assert.ok(await button('확정하고 다음 사진').isVisible())
  await click('실행 취소')
  assert.equal(await value('height'), 1.73)

  await click('벽·문 편집')
  const wall = await center('[data-wall="north2"]')
  await drag(wall, { x: wall.x, y: wall.y + factor / 2 })
  await screenshot('partitions')
  await click('편집 완료')
  await click('확대')
  await click('화면에 맞추기')
  const b = await center('[data-id="B"] .pin')
  const plan = await el('.floor-plan').boundingBox()
  await button('D.jpg 선택').dragTo(el('.floor-plan'), {
    targetPosition: { x: b.x - plan.x + factor, y: b.y - plan.y + factor },
  })
  assert.equal(await selected(), 'D')
  assert.ok(Math.abs((await value('x')) - (original.cameras[1].x + 1)) < 0.04)
  const file = await download()
  assert.equal(file.cameras[0].confirmed, true)
  assert.equal(file.cameras[0].pitch, -13)
  assert.equal(file.cameras.length, 12)
  assert.ok(Math.abs(file.layout.north2 - 4.82) < 0.03)
  assert.equal(file.layout.south3, 4.32)
  await click('초기화')
  await el('input[type=file]').setInputFiles(resultPath)
  await el('.toast').waitFor()
  assert.deepEqual(await download(), file)

  await click('3D 보기')
  await el('.pin3d.active').waitFor()
  assert.equal(await el('.pin3d').count(), 12)
  await click('3D 카메라 A')
  await screenshot('model')
  await click('카메라 시점')
  await el('.crosshair').waitFor()
  await page.keyboard.press('ArrowLeft')
  assert.equal(await selected(), 'A')
  assert.deepEqual(await download(), file)
  await click('사진 맞추기')
  await click('둘러보기')
  await click('사진 맞추기')
  const lens = await center('.frame canvas')
  const heading = await value('heading')
  await drag(lens, { x: lens.x - 66, y: lens.y })
  assert.ok((await value('heading')) > heading)
  await page.getByLabel('사진 불투명도').press('Home')
  await page.getByLabel('사진 불투명도').press('ArrowRight')
  await page.getByLabel('사진 불투명도').click()
  assert.ok(await el('img.overlay').evaluate((e) => Number(e.style.opacity) > 0.4))
  await screenshot('overlay')
  await click('평면도')
  for (let i = 0; i < 12; i++) await click('확정하고 다음 사진')
  const done = await download()
  assert.ok(done.cameras.every((c) => c.confirmed))
  assert.deepEqual(
    done.cameras.map((c) => c.photo),
    photos,
  )
  await el('input[type=file]').setInputFiles({
    name: 'invalid.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{}'),
  })
  await page.getByText(/불러올 수 없습니다/).waitFor()
  assert.deepEqual(await download(), done)
  await page.reload()
  assert.deepEqual(await download(), done)
  assert.deepEqual(issues, [])
  console.log(
    '301 mapper: 12 photos, touch, drag and rotate, revisions, 3D, confirmation, storage and JSON verified.',
  )
} finally {
  await browser.close()
}
