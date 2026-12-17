import test from 'node:test'
import assert from 'node:assert/strict'
import { checkBarobill, invoiceSchedule, sendInvoice } from '../worker/barobill'
import { company } from '../src/lib/company'
import { price, totals } from '../src/lib/booking'
import type { Env } from '../worker/env'
import type { Row } from '../worker/store'

const env = {
  BAROBILL_MODE: 'test-draft',
  BAROBILL_CERT_KEY: 'mock-key',
  BAROBILL_CORP_NUM: company.businessNo.replaceAll('-', ''),
  BAROBILL_USER_ID: 'mock',
  BAROBILL_CEO: '대표',
  BAROBILL_ADDR: '주소',
  BAROBILL_CONTACT: '담당자',
  BAROBILL_EMAIL: 'supplier@example.invalid',
  BAROBILL_TEST_EMAIL: 'internal@example.invalid',
} as Env
const slot = { day: '2026-12-17', room: 'A', period: 'day' } as const
const lines = [slot, { ...slot, period: 'evening' as const }].map((s) => ({ ...s, ...price(s) }))
const order = {
  id: 'LCtest',
  demo: 0,
  proof: 'invoice',
  payment_key: 'mock',
  invoice: JSON.stringify({
    businessNo: '1234567890',
    company: '교육 & 대관',
    email: 'customer@example.invalid',
  }),
  lines: JSON.stringify(lines),
  amount: totals(lines).total,
} as Row

test('Barobill requires the actual supplier, matching payment environment and an isolated test mailbox', () => {
  for (const config of [
    { ...env, BAROBILL_MODE: 'disabled' },
    { ...env, BAROBILL_MODE: 'live-draft' },
    { ...env, BAROBILL_CORP_NUM: '0000000000' },
    { ...env, BAROBILL_TEST_EMAIL: '' },
    { ...env, BAROBILL_CERT_KEY: '' },
  ])
    assert.equal(invoiceSchedule(config, 'test', order), null)
  assert.equal(invoiceSchedule(env, 'live', order), null)
  assert.equal(invoiceSchedule(env, null, order), null)
})

test('Only matching single-day orders qualify after the last booked period in KST', () => {
  assert.equal(invoiceSchedule(env, 'test', order)?.due, Date.parse('2026-12-17T23:00:00+09:00'))
  for (const change of [
    { demo: 1 },
    { payment_key: null },
    { proof: 'card' as const },
    { invoice: null },
    { amount: order.amount - 1 },
    { lines: JSON.stringify([lines[0], { ...lines[1], day: '2026-12-18' }]) },
  ])
    assert.equal(invoiceSchedule(env, 'test', { ...order, ...change }), null)
})

test('An admin check uses only read operations, preserves zero balance and returns no credentials', async (t) => {
  const result: Record<string, string> = {
    CheckCERTIsValid: '1',
    GetCertificateExpireDate: '2027-01-01',
    GetBalanceCostAmount: '0',
  }
  const request = t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(url, 'https://testws.baroservice.com/TI.asmx')
    assert.equal(init.redirect, 'manual')
    const name = (init.headers as Record<string, string>).SOAPAction.split('/').at(-1)!.replace('"', '')
    assert.ok(name in result)
    return new Response(
      `<Envelope><Body><${name}Response><${name}Result>${result[name]}</${name}Result></${name}Response></Body></Envelope>`,
    )
  })
  assert.deepEqual(await checkBarobill(env, 'test', true), { mode: 'demo' })
  assert.deepEqual(await checkBarobill(env, 'live', false), { mode: 'incomplete' })
  assert.equal(request.mock.callCount(), 0)
  assert.deepEqual(await checkBarobill(env, 'test', false), {
    mode: 'test-draft',
    certificate: true,
    expires: '2027-01-01',
    balance: 0,
  })
  assert.equal(request.mock.callCount(), 3)
})

test('Drafts for a live transfer never trigger issue or send SMS and reject a negative response', async (t) => {
  const live = { ...env, BAROBILL_MODE: 'live-draft' }
  const request = t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(url, 'https://ws.baroservice.com/TI.asmx')
    assert.match(String(init.body), /<RegistTaxInvoiceEX /)
    assert.match(String(init.body), /<IssueTiming>1<\/IssueTiming>/)
    assert.match(String(init.body), /customer@example.invalid/)
    assert.doesNotMatch(String(init.body), /RegistAndIssue|SendSMS|internal@example.invalid/)
    return new Response(
      '<Envelope><Body><RegistTaxInvoiceEXResponse><RegistTaxInvoiceEXResult>-26001</RegistTaxInvoiceEXResult></RegistTaxInvoiceEXResponse></Body></Envelope>',
    )
  })
  const schedule = invoiceSchedule(live, 'live', order)
  assert.ok(schedule)
  assert.deepEqual(await sendInvoice(live, order, schedule), { state: 'failed', ref: '-26001' })
  assert.equal(request.mock.callCount(), 1)
})
