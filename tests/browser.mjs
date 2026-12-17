import { chromium } from 'playwright'
import { mkdir, readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { testPayments } from './payment-browser.mjs'
import { certificatePDF, sample } from './certificate.mjs'

const baseURL = process.env.BASE_URL || 'http://127.0.0.1:8787'
const path = 'test-results/'
await mkdir(path, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  // The first screen draws the 3D lobby.
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ baseURL, viewport: { width: 1440, height: 980 } })
  const issues = []
  page.on('pageerror', (err) => issues.push(err.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') issues.push(msg.text().slice(0, 220))
  })
  page.setDefaultTimeout(Number(process.env.BROWSER_TEST_TIMEOUT_MS || 6500))
  await page.goto('/')
  await page.locator('.board').waitFor()
  await page.evaluate(() => document.fonts.ready)
  const sizes = [
    [1440, 980],
    [1024, 850],
    [768, 1000],
    [390, 844],
    [360, 740],
  ]
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height })
    await page.screenshot({ path: path + width + '.png', fullPage: true })
    assert.equal(await page.evaluate(() => document.body.scrollWidth), width)
  }
  if (!process.argv.includes('--layout')) {
    const click = (name) => page.getByRole('button', { name, exact: true }).last().click()
    const fill = (name, value) => page.locator('dialog input[name="' + name + '"]').fill(value)
    await page.setViewportSize({ width: 1280, height: 900 })
    // Same-day reservations cannot be cancelled, including in the demo.
    const future = page.locator('.dates button:enabled:not([aria-current])')
    if (!(await future.count())) await click('다음 달')
    await future.first().click()
    await page.locator('.room').first().locator('button.slot:enabled').last().click()
    await click('견적서 작성')
    for (const [name, value] of Object.entries({
      company: '테스트교육원',
      businessNo: '123-45-67890',
      contact: '테스트담당자',
      phone: '010-0000-0000',
      email: 'test@example.invalid',
    })) {
      await fill(name, value)
    }
    await click('견적서 생성')
    await page.locator('.quoteSheet').waitFor()
    await page.screenshot({ path: path + 'quote.png' })
    const download = page.waitForEvent('download')
    await page.getByText('PDF 저장').click()
    await (await download).saveAs(path + 'quote.pdf')
    const buffer = await readFile(path + 'quote.pdf')
    assert.ok(
      buffer.length > 1000000 && buffer.subarray(0, 4).toString() === '%PDF',
      'PDF must include full Korean font',
    )
    await click('이메일 전송')
    await click('이메일 전송 테스트')
    await page.getByText('테스트 전송 완료').waitFor()
    await click('견적서 보기')
    await click('이 견적으로 예약하기')
    await click('로컬 테스트 로그인')
    await page.getByText('세금계산서 신청', { exact: true }).waitFor()
    assert.equal(await page.locator('dialog input[name=booker]').inputValue(), '')
    await fill('booker', '예약담당자')
    // The business details come from the uploaded certificate, not from typing.
    assert.equal(await page.locator('dialog input[name=ceo]').count(), 0)
    assert.equal(await page.locator('dialog input[name=email]').inputValue(), 'test@example.invalid')
    await page
      .locator('dialog input[name=certificate]')
      .setInputFiles(await certificatePDF(path + 'certificate.pdf'))
    await page.locator('dialog input[name=ceo]').waitFor()
    for (const [name, value] of Object.entries(sample))
      assert.equal(await page.locator('dialog input[name="' + name + '"]').inputValue(), value)
    await page.getByText('견적서의 사업자등록번호(123-45-67890)와 달라').waitFor()
    await page.screenshot({ path: path + 'certificate-scan.png' })
    // Only the wrong field is corrected by hand.
    await fill('address', sample.address + ' 301호')
    await page.getByRole('checkbox').check()
    const reserve = page.getByRole('button', { name: /예약하고 결제하기/ })
    await reserve.click()
    await page.getByRole('dialog', { name: '테스트 결제' }).waitFor()
    await page.screenshot({ path: path + 'test-payment.png' })
    const latestOrder = async () => (await (await page.request.get('/api/orders')).json())[0]
    assert.equal((await latestOrder()).status, 'held')
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await click('결제 취소')
    await page.getByText(/결제를 취소했습니다/).waitFor()
    assert.equal((await latestOrder()).status, 'failed')
    assert.equal(await page.locator('dialog input[name=ceo]').inputValue(), '김테스트')
    await reserve.click()
    await page.getByRole('button', { name: /테스트 결제/ }).click()
    await page.getByText('테스트 · 예약 확정').waitFor()
    await click('내 예약 보기')
    await page.screenshot({ path: path + 'booked.png' })
    page.on('dialog', (d) => d.accept())
    await page.getByRole('button', { name: '테스트 예약 취소' }).first().click()
    await page.getByText('취소 완료').first().waitFor()
    await click('닫기')
    await click('운영 관리')
    await click('바로빌 연결 · 인증서 · 잔액 확인')
    await page.getByText('로컬 데모에서는 바로빌을 호출하지 않습니다.').waitFor()
    await click('선택한 구간 차단')
    await click('차단 해제')
    await page.getByText('선택한 구간 차단').waitFor()
    await click('닫기')
    await page.setViewportSize({ width: 390, height: 844 })
    await page.locator('.room').last().locator('button.slot:enabled').last().click()
    await page.locator('.mobileBar .primary').click()
    await page.locator('dialog input[name=mobile]').waitFor()
    await page.screenshot({ path: path + 'mobile-form.png' })
    await fill('booker', '예약담당자')
    await fill('mobile', '010-0000-0000')
    await page.getByRole('checkbox').check()
    await reserve.click()
    await page.getByRole('dialog', { name: '테스트 결제' }).waitFor()
    await page.keyboard.press('Escape')
    await page.getByText(/결제를 취소했습니다/).waitFor()
    assert.equal((await latestOrder()).status, 'failed')
  }
  assert.deepEqual(issues, [])
  if (!process.argv.includes('--layout')) {
    await page.close()
    await testPayments(browser, baseURL)
  }
  console.log(
    'PASS desktop, tablet and mobile',
    process.argv.includes('--layout') ? 'layout' : 'quote, PDF, email, reservation, cancellation and admin',
  )
} finally {
  await browser.close()
}
