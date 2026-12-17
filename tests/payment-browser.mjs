import assert from 'node:assert/strict'

// Exercise the real SDK loader, the app's redirects and local D1. Only the provider is simulated.
// Place the provider controls outside the app, where a native modal would block interaction.
function tossStub(key) {
  if (document.querySelector('dialog:modal')) throw Error('A dialog is blocking checkout')
  const redirect = async (request, amount) => {
    const url = new URL(window.fail ? request.failUrl : request.successUrl)
    if (window.fail) url.searchParams.set('code', 'PAY_PROCESS_CANCELED')
    else {
      url.searchParams.set('orderId', request.orderId)
      url.searchParams.set('amount', String(amount.value))
      url.searchParams.set('paymentKey', 'demo-' + request.orderId)
    }
    location.assign(url)
  }
  if (key === 'test_ck_browser') {
    return {
      payment: () => ({
        requestPayment: async (request) => {
          if (request.method !== 'TRANSFER' || request.transfer.cashReceipt.type !== '지출증빙')
            throw Error('Incorrect transfer parameters')
          await redirect(request, request.amount)
        },
      }),
    }
  }
  if (key !== 'test_gck_browser') throw Error('Unexpected client key')
  let amount, orderName
  return {
    widgets: () => ({
      setAmount: async (value) => {
        amount = value
      },
      renderPaymentWindow: async (options) => {
        if (!amount?.value || amount.currency !== 'KRW') throw Error('Missing amount')
        orderName = options.orderName
        const events = {}
        const ui = document.createElement('div')
        ui.style.cssText = 'position:fixed;inset:0;z-index:50;background:white'
        document.body.append(ui)
        for (const method of ['CARD', 'TRANSFER', 'cancel']) {
          const button = document.createElement('button')
          button.textContent = method
          button.onclick = () => {
            if (method === 'cancel') {
              ui.remove()
              events.cancel()
            } else events.paymentRequest({ paymentMethod: { method } })
          }
          ui.append(button)
        }
        return {
          on: (name, callback) => {
            events[name] = callback
          },
          destroy: async () => ui.remove(),
        }
      },
      requestPayment: async (request) => {
        if (!orderName || request.orderName !== orderName) throw Error('Order name changed')
        await redirect(request, amount)
      },
    }),
  }
}

export async function testPayments(browser, baseURL) {
  const page = await browser.newPage({ baseURL, viewport: { width: 390, height: 844 } })
  const snapshot = await (await page.request.get('/api/snapshot')).json()
  assert.equal(snapshot.demo, true, 'Only run against the local demo')
  page.setDefaultTimeout(12000)
  const button = (name) => page.getByRole('button', { name, exact: true })
  const mobile = page.locator('input[name=mobile]')
  const booker = page.getByPlaceholder('예약 담당자 이름을 입력해 주세요')
  // Starting from the booking chip, choosing both parts should take the guest straight through login.
  await page.goto('/')
  await page.locator('.chips').getByText('예약하기', { exact: true }).click()
  await page.locator('.chips button').nth(1).click()
  await page
    .locator('.chips button')
    .filter({ hasText: /이브닝|데이/ })
    .first()
    .click()
  await button('로컬 테스트 로그인').click()
  await mobile.waitFor()
  assert.equal(await booker.inputValue(), '')
  assert.equal(await booker.evaluate((el) => el.validity.valueMissing), true)
  await button('닫기').click()
  await page.locator('.summary').getByText('전체 삭제').click()
  let key = 'test_gck_browser'
  await page.route('**/api/snapshot', async (route) => {
    const response = await route.fetch()
    await route.fulfill({ json: { ...(await response.json()), demo: false, paymentKey: key } })
  })
  await page.route('https://js.tosspayments.com/v2/standard', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: 'window.TossPayments = ' + tossStub.toString(),
    }),
  )
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  const reserve = page.getByRole('button', { name: /예약하고 결제하기/ })
  const fill = async () => {
    await booker.fill('예약담당자')
    await mobile.fill('010-0000-0000')
    await page.getByRole('checkbox').check()
  }
  const orders = async () => (await page.request.get('/api/orders')).json()
  const booked = async () => {
    await page.getByRole('heading', { name: '예약 확정' }).waitFor()
    assert.equal(await page.evaluate(() => sessionStorage.getItem('pendingOrder')), null)
    assert.equal(await page.evaluate(() => sessionStorage.getItem('cart')), '[]')
    const order = (await orders())[0]
    assert.equal(order.status, 'confirmed')
    const cancel = await page.request.post('/api/orders/' + order.id + '/cancel', {
      headers: { Origin: baseURL },
      data: {},
    })
    assert.ok(cancel.ok())
  }
  try {
    await page.goto('/')
    await page.locator('.chatForm input').fill('내일 이브닝 예약해 줘')
    await button('보내기').click()
    await fill()
    await reserve.click()
    await button('cancel').waitFor()
    assert.equal((await orders())[0].status, 'held')
    const refreshed = page.waitForResponse('**/api/snapshot')
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await refreshed
    await button('cancel').click()
    await page.getByText(/결제를 취소했습니다/).waitFor()
    assert.equal(await mobile.inputValue(), '010-0000-0000')
    assert.equal((await orders())[0].status, 'failed')
    await reserve.click()
    await button('TRANSFER').waitFor()
    const retryId = (await orders())[0].id
    await button('TRANSFER').click()
    await page.getByText(/결제창에서 카드를 선택/).waitFor()
    await button('결제창으로 돌아가기').click()
    assert.equal((await orders())[0].status, 'held')
    assert.equal((await orders())[0].id, retryId)
    await page.evaluate(() => {
      window.fail = true
    })
    await button('CARD').click()
    await page.getByText(/결제를 취소했습니다/).waitFor()
    assert.equal((await orders())[0].status, 'failed')
    // The provider may refuse the payment after successful authentication.
    await page.route(
      '**/api/payments/confirm',
      async (route) => {
        const { orderId } = route.request().postDataJSON()
        const cancel = await page.request.post('/api/orders/' + orderId + '/abandon', {
          headers: { Origin: baseURL },
          data: {},
        })
        assert.ok(cancel.ok())
        await route.fulfill({ json: (await orders())[0] })
      },
      { times: 1 },
    )
    await fill()
    await reserve.click()
    await button('CARD').click()
    await page.getByText(/결제를 완료하지 못했습니다/).waitFor()
    assert.equal((await orders())[0].status, 'failed')
    await fill()
    await reserve.click()
    await button('CARD').click()
    await booked()
    await page.goto('/')
    await page.locator('.chatForm input').fill('내일 이브닝 예약할게요')
    await button('보내기').click()
    await fill()
    await page.locator('dialog select').selectOption('income')
    await reserve.click()
    await button('TRANSFER').click()
    await booked()
    key = 'test_ck_browser'
    await page.goto('/')
    await page.locator('.chatForm input').fill('모레 이브닝 예약 진행')
    await button('보내기').click()
    await fill()
    await page.locator('dialog select').selectOption('expense')
    await reserve.click()
    await booked()
    assert.deepEqual(errors, [])
    console.log(
      'PASS chat checkout, widget dismissal, proof validation, cancellation redirect, card and transfer',
    )
  } finally {
    await page.close()
  }
}
