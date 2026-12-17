import { XMLBuilder, XMLParser } from 'fast-xml-parser'
import { z } from 'zod'
import { billRows, plan, totals, type Invoice, type Line } from '../src/lib/booking'
import { company } from '../src/lib/company'
import type { Env } from './env'
import type { Row } from './store'

type Environment = 'test' | 'live'
type Mode = 'test-draft' | 'live-draft' | 'test' | 'live-on-use'
type Action =
  | 'RegistTaxInvoiceEX'
  | 'RegistAndIssueTaxInvoice'
  | 'GetTaxInvoiceStateEX'
  | 'GetCertificateExpireDate'
  | 'CheckCERTIsValid'
  | 'GetBalanceCostAmount'

function settings(
  env: Env,
  payment: Environment | null,
): { mode: Mode; test: boolean; draft: boolean } | null {
  const mode = env.BAROBILL_MODE
  if (mode !== 'test-draft' && mode !== 'live-draft' && mode !== 'test' && mode !== 'live-on-use') return null
  const test = mode === 'test' || mode === 'test-draft'
  if (
    (test ? 'test' : 'live') !== payment ||
    !env.BAROBILL_CERT_KEY?.trim() ||
    env.BAROBILL_CORP_NUM !== company.businessNo.replaceAll('-', '') ||
    !env.BAROBILL_USER_ID?.trim() ||
    !env.BAROBILL_CEO?.trim() ||
    !env.BAROBILL_ADDR?.trim() ||
    !env.BAROBILL_CONTACT?.trim() ||
    !z.email().safeParse(env.BAROBILL_EMAIL).success ||
    (test && !z.email().safeParse(env.BAROBILL_TEST_EMAIL).success)
  )
    return null
  return { mode, test, draft: mode === 'test-draft' || mode === 'live-draft' }
}

export function invoiceSchedule(env: Env, payment: Environment | null, order: Row) {
  const config = settings(env, payment)
  if (!config || order.demo || order.proof !== 'invoice' || !order.invoice || !order.payment_key) return null
  const lines: Line[] = JSON.parse(order.lines)
  const total = totals(lines)
  if (
    !lines.length ||
    lines.some((l) => l.day !== lines[0].day || l.net + l.tax !== l.total) ||
    total.total !== order.amount
  )
    return null
  const lastHour = Math.max(...lines.map((l) => plan[l.period].end))
  const due = Date.parse(lines[0].day + 'T00:00:00+09:00') + lastHour * 3600000
  return { ...config, due, day: lines[0].day, lines }
}

function envelope(env: Env, action: Action, fields: object) {
  const params = new XMLBuilder({}).build({
    CERTKEY: env.BAROBILL_CERT_KEY,
    CorpNum: env.BAROBILL_CORP_NUM,
    ...fields,
  })
  return (
    '<?xml version="1.0" encoding="utf-8"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body>' +
    '<' +
    action +
    ' xmlns="http://ws.baroservice.com/">' +
    params +
    '</' +
    action +
    '></soap:Body></soap:Envelope>'
  )
}

async function call(env: Env, test: boolean, action: Action, fields: object = {}): Promise<unknown> {
  const response = await fetch(
    test ? 'https://testws.baroservice.com/TI.asmx' : 'https://ws.baroservice.com/TI.asmx',
    {
      method: 'POST',
      redirect: 'manual',
      headers: {
        'Content-Type': 'text/xml; charset=utf-8',
        SOAPAction: '"http://ws.baroservice.com/' + action + '"',
      },
      body: envelope(env, action, fields),
      signal: AbortSignal.timeout(15000),
    },
  )
  if (!response.ok) throw new Error('Barobill HTTP ' + response.status)
  // Keep leading zeros in identifiers and NTS approval numbers.
  const xml = new XMLParser({ removeNSPrefix: true, processEntities: false, parseTagValue: false }).parse(
    await response.text(),
  )
  return xml?.Envelope?.Body?.[action + 'Response']?.[action + 'Result']
}

export async function checkBarobill(env: Env, payment: Environment | null, demo: boolean) {
  if (demo) return { mode: 'demo' }
  if (!env.BAROBILL_MODE || env.BAROBILL_MODE === 'disabled') return { mode: 'disabled' }
  const config = settings(env, payment)
  if (!config) return { mode: 'incomplete' }
  const get = (action: 'CheckCERTIsValid' | 'GetCertificateExpireDate' | 'GetBalanceCostAmount') =>
    call(env, config.test, action).catch(() => null)
  const [valid, expiry, balance] = await Promise.all([
    get('CheckCERTIsValid'),
    get('GetCertificateExpireDate'),
    get('GetBalanceCostAmount'),
  ])
  return {
    mode: config.mode,
    certificate: valid === '1' ? true : typeof valid === 'string' && /^-\d+$/.test(valid) ? false : null,
    expires: typeof expiry === 'string' && /^\d{4}-\d\d-\d\d$/.test(expiry) ? expiry : null,
    balance: typeof balance === 'string' && /^\d+$/.test(balance) ? Number(balance) : null,
  }
}

function invoiceFields(env: Env, row: Row, lines: Line[], test: boolean) {
  const customer: Invoice = JSON.parse(row.invoice!)
  const date = lines[0].day.replaceAll('-', '')
  const sum = totals(lines)
  return {
    Invoice: {
      InvoicerParty: {
        ContactID: env.BAROBILL_USER_ID,
        CorpNum: env.BAROBILL_CORP_NUM,
        MgtNum: row.id,
        CorpName: company.name,
        CEOName: env.BAROBILL_CEO,
        Addr: env.BAROBILL_ADDR,
        ContactName: env.BAROBILL_CONTACT,
        Email: env.BAROBILL_EMAIL,
      },
      InvoiceeParty: {
        CorpNum: customer.businessNo,
        CorpName: customer.company,
        CEOName: customer.ceo,
        Addr: customer.address,
        ContactName: customer.contact,
        TEL: customer.phone,
        Email: test ? env.BAROBILL_TEST_EMAIL : customer.email,
      },
      IssueDirection: 1,
      TaxInvoiceType: 1,
      TaxType: 1,
      TaxCalcType: 1,
      PurposeType: 1,
      WriteDate: date,
      AmountTotal: sum.net,
      TaxTotal: sum.tax,
      TotalAmount: sum.total,
      TaxInvoiceTradeLineItems: {
        TaxInvoiceTradeLineItem: billRows(lines).map((l) => ({
          PurchaseExpiry: date,
          Name: l.kind === 'course' ? '강의 ' + l.name + ' (6시간)' : 'AI 실습실 대관 ' + l.name,
          ChargeableUnit: 1,
          UnitPrice: l.net,
          Amount: l.net,
          Tax: l.tax,
        })),
      },
    },
  }
}

export async function sendInvoice(
  env: Env,
  row: Row,
  schedule: NonNullable<ReturnType<typeof invoiceSchedule>>,
) {
  const { test, draft, lines } = schedule
  const fields = invoiceFields(env, row, lines, test)
  // The draft path cannot send an email, sign a document or trigger automatic approval.
  const code = draft
    ? await call(env, test, 'RegistTaxInvoiceEX', { ...fields, IssueTiming: 1 })
    : await call(env, test, 'RegistAndIssueTaxInvoice', {
        ...fields,
        SendSMS: false,
        ForceIssue: false,
        MailTitle: '렛츠코딩라운지 대관 전자세금계산서',
      })
  if (code === '1') return { state: draft ? 'draft' : test ? 'test' : 'issued', ref: row.id }
  if (typeof code === 'string' && /^-\d+$/.test(code)) return { state: 'failed', ref: code }
  return { state: 'unknown' }
}

const statusSchema = z.object({
  MgtKey: z.string(),
  BarobillState: z.string().regex(/^\d{4}$/),
  NTSSendState: z.string().regex(/^[0-5]$/),
  NTSSendKey: z.string().max(24).optional(),
  NTSSendResult: z.string().max(6).optional(),
})

export async function pollInvoices(env: Env, payment: Environment | null, now: number) {
  // Turning off new drafts must not stop tracking documents already sent to the provider.
  if (!payment || !env.BAROBILL_CERT_KEY || env.BAROBILL_CORP_NUM !== company.businessNo.replaceAll('-', ''))
    return
  const test = payment === 'test'
  const jobs = await env.DB.prepare(
    `SELECT id,order_id,state FROM jobs
    WHERE kind='barobill' AND invoice_mode IN (?,?)
    AND state IN ('draft','issued','unknown','test','sending')
    AND coalesce(checked_at,updated)<=? ORDER BY coalesce(checked_at,updated) LIMIT 5`,
  )
    .bind(test ? 'test-draft' : 'live-draft', test ? 'test' : 'live-on-use', now - 300000)
    .all<{ id: string; order_id: string; state: string }>()
  for (const job of jobs.results) {
    const result = await call(env, test, 'GetTaxInvoiceStateEX', { MgtKey: job.order_id }).catch(() => null)
    const parsed = statusSchema.safeParse(result)
    if (!parsed.success || parsed.data.MgtKey !== job.order_id) {
      // A lookup failure never authorizes resubmission.
      await env.DB.prepare(
        `UPDATE jobs SET checked_at=?,
        state=CASE WHEN updated<=? THEN 'review' ELSE state END
        WHERE id=? AND state=? AND coalesce(checked_at,0)<?`,
      )
        .bind(now, now - 86400000, job.id, job.state, now)
        .run()
      continue
    }
    const data = parsed.data
    const status = Number(data.BarobillState),
      nts = Number(data.NTSSendState)
    let state = 'review'
    if (status === 1000) state = 'draft'
    else if ([3011, 3014, 3021].includes(status)) {
      if (nts === 4) state = test ? 'test_sent' : 'sent'
      else if (nts === 5) state = 'send_failed'
      else state = nts === 2 || nts === 3 ? 'sending' : test ? 'test' : 'issued'
    } else if (status === 5031) state = 'revoked'
    await env.DB.prepare(
      `UPDATE jobs SET state=?,barobill_state=?,nts_state=?,nts_key=?,nts_result=?,checked_at=?,updated=?
      WHERE id=? AND state=? AND coalesce(checked_at,0)<?`,
    )
      .bind(
        state,
        status,
        nts,
        data.NTSSendKey || null,
        data.NTSSendResult || null,
        now,
        now,
        job.id,
        job.state,
        now,
      )
      .run()
  }
}
