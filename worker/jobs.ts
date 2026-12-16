import { XMLBuilder, XMLParser } from 'fast-xml-parser'
import { kstDay, plan, shift, starts, totals, won, type Invoice, type Line } from '../src/lib/booking'
import { hex, uid, type Env } from './env'
import { expire, type Row } from './store'
import { reconcile } from './payments'

type Result = { state: 'accepted' | 'review' | 'issued' | 'test' | 'failed' | 'skipped'; ref?: string }
// Days before the first day of use on which a reminder is sent, keyed by job kind.
const reminders: Record<string, number> = { remind7: 7, remind1: 1 }
const firstLine = (lines: Line[]) => [...lines].sort((a, b) => starts(a) - starts(b))[0]

// days is 0 for the confirmation and the number of days left for a reminder.
async function notify(env: Env, row: Row, days: number, now: number): Promise<Result> {
  const lines: Line[] = JSON.parse(row.lines)
  const { day, room, period } = firstLine(lines)
  // A reminder that could not go out on its day would state the wrong number of days.
  if (days && shift(kstDay(now), days) !== day) return { state: 'skipped' }
  if (!env.TOSS_SECRET_KEY?.startsWith('live_sk_')) return { state: 'test' }
  const schedule =
    day +
    ' ' +
    room +
    '실 ' +
    plan[period].name +
    ' ' +
    plan[period].hours +
    (lines.length > 1 ? ' 외 ' + (lines.length - 1) + '개 구간' : '')
  const date = new Date().toISOString(),
    salt = uid()
  const enc = new TextEncoder()
  if (!env.SOLAPI_API_KEY || !env.SOLAPI_API_SECRET || !env.SOLAPI_SENDER) return { state: 'review' }
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(env.SOLAPI_API_SECRET),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const signature = hex(await crypto.subtle.sign('HMAC', key, enc.encode(date + salt)))
  const authorization =
    'HMAC-SHA256 apiKey=' +
    env.SOLAPI_API_KEY +
    ', date=' +
    date +
    ', salt=' +
    salt +
    ', signature=' +
    signature
  const templateId = days ? env.SOLAPI_REMINDER_TEMPLATE_ID : env.SOLAPI_TEMPLATE_ID
  const message = {
    to: row.mobile,
    from: env.SOLAPI_SENDER,
    text:
      (days
        ? '[렛츠코딩라운지] 이용일까지 ' + days + '일 남았습니다. ' + row.id + '\n' + schedule
        : '[렛츠코딩라운지] 예약 확정 ' + row.id + '\n' + schedule + '\n' + won(row.amount)) +
      '\n' +
      env.SITE_URL +
      '/my',
    ...(env.SOLAPI_PF_ID &&
      templateId && {
        type: 'ATA',
        kakaoOptions: {
          pfId: env.SOLAPI_PF_ID,
          templateId,
          disableSms: false,
          variables: {
            '#{예약번호}': row.id,
            '#{이용일정}': schedule,
            ...(days ? { '#{남은일수}': String(days) } : { '#{결제금액}': won(row.amount) }),
          },
        },
      }),
  }
  const response = await fetch('https://api.solapi.com/messages/v4/send-many/detail', {
    method: 'POST',
    headers: { authorization, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages: [message] }),
    signal: AbortSignal.timeout(10000),
  })
  if (!response.ok) return { state: 'review' }
  const result = await response.json<{ groupInfo?: { groupId: string }; failedMessageList?: unknown[] }>()
  const ref = result.groupInfo?.groupId
  return { state: result.failedMessageList?.length ? 'failed' : ref ? 'accepted' : 'review', ref }
}

// Reminders go out once, in the daytime, 7 days and 1 day before the first day of use.
// An order paid today has just received its confirmation and is left alone until tomorrow.
function queueReminders(db: D1Database, now: number) {
  const hour = new Date(now + 9 * 3600000).getUTCHours()
  if (hour < 10 || hour >= 20) return []
  const today = kstDay(now)
  return Object.entries(reminders).map(([kind, days]) =>
    db
      .prepare(
        `INSERT OR IGNORE INTO jobs(id,order_id,kind,state,updated)
      SELECT ?||'-'||id,id,?,'pending',? FROM orders WHERE status='confirmed' AND demo=0 AND paid_at<?
      AND (SELECT min(value->>'day') FROM json_each(lines))=?`,
      )
      .bind(kind, kind, now, Date.parse(today + 'T00:00:00+09:00'), shift(today, days)),
  )
}

export function invoiceBody(env: Env, row: Row, lines: Line[]) {
  const customer: Invoice = JSON.parse(row.invoice!)
  const date = lines[0].day.replaceAll('-', '')
  const sum = totals(lines)
  const fields = {
    CERTKEY: env.BAROBILL_CERT_KEY,
    CorpNum: env.BAROBILL_CORP_NUM,
    Invoice: {
      InvoicerParty: {
        ContactID: env.BAROBILL_USER_ID,
        CorpNum: env.BAROBILL_CORP_NUM,
        MgtNum: row.id,
        CorpName: '주식회사 렛츠코딩',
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
        Email: customer.email,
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
        TaxInvoiceTradeLineItem: lines.map((l) => ({
          PurchaseExpiry: date,
          Name: 'AI 실습실 대관 ' + l.room + '실 ' + plan[l.period].name,
          ChargeableUnit: 1,
          UnitPrice: l.net,
          Amount: l.net,
          Tax: l.tax,
        })),
      },
    },
    SendSMS: false,
    ForceIssue: false,
    MailTitle: '렛츠코딩라운지 대관 전자세금계산서',
  }
  return (
    '<?xml version="1.0" encoding="utf-8"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body>' +
    '<RegistAndIssueTaxInvoice xmlns="http://ws.baroservice.com/">' +
    new XMLBuilder({}).build(fields) +
    '</RegistAndIssueTaxInvoice></soap:Body></soap:Envelope>'
  )
}

async function issue(env: Env, row: Row): Promise<Result> {
  const lines: Line[] = JSON.parse(row.lines)
  const test = env.BAROBILL_MODE === 'test' && env.TOSS_SECRET_KEY?.startsWith('test_sk_')
  const live = env.BAROBILL_MODE === 'live-on-use' && env.TOSS_SECRET_KEY?.startsWith('live_sk_')
  if (
    (!test && !live) ||
    !env.BAROBILL_CERT_KEY ||
    !env.BAROBILL_CORP_NUM ||
    !env.BAROBILL_USER_ID ||
    !env.BAROBILL_CEO ||
    !env.BAROBILL_ADDR ||
    !env.BAROBILL_CONTACT ||
    !env.BAROBILL_EMAIL ||
    !row.invoice ||
    !row.payment_key ||
    row.proof !== 'invoice' ||
    totals(lines).total !== row.amount ||
    lines.some((l) => l.day !== kstDay(Date.now()))
  )
    return { state: 'review' }
  const response = await fetch(
    test ? 'https://testws.baroservice.com/TI.asmx' : 'https://ws.baroservice.com/TI.asmx',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'text/xml; charset=utf-8',
        SOAPAction: '"http://ws.baroservice.com/RegistAndIssueTaxInvoice"',
      },
      body: invoiceBody(env, row, lines),
      signal: AbortSignal.timeout(15000),
    },
  )
  if (!response.ok) return { state: 'review' }
  const xml = new XMLParser({ removeNSPrefix: true, processEntities: false }).parse(await response.text())
  const code = xml?.Envelope?.Body?.RegistAndIssueTaxInvoiceResponse?.RegistAndIssueTaxInvoiceResult
  if (code === 1) return { state: test ? 'test' : 'issued', ref: row.id }
  return { state: code < 0 ? 'failed' : 'review', ref: String(code) }
}

export async function processJobs(env: Env, now = Date.now()) {
  const db = env.DB
  const today = kstDay(now)
  // Only one worker may take a job. Unknown provider outcomes require manual review.
  const rows = await db
    .prepare(
      `SELECT j.id AS job_id,j.kind,o.* FROM jobs j JOIN orders o ON o.id=j.order_id
    WHERE j.state='pending' AND o.status='confirmed' AND o.demo=0
    AND (j.kind<>'barobill' OR json_extract(o.lines,'$[0].day')<=?) ORDER BY j.updated LIMIT 5`,
    )
    .bind(today)
    .all<Row & { job_id: string; kind: string }>()
  for (const row of rows.results) {
    const lock = await db
      .prepare(
        `UPDATE jobs SET state='processing',updated=? WHERE id=? AND state='pending'
      AND EXISTS(SELECT 1 FROM orders WHERE id=jobs.order_id AND status='confirmed')`,
      )
      .bind(Date.now(), row.job_id)
      .run()
    if (!lock.meta.changes) continue
    let outcome: Result
    try {
      outcome =
        row.kind === 'barobill' ? await issue(env, row) : await notify(env, row, reminders[row.kind] ?? 0, now)
    } catch {
      outcome = { state: 'review' }
    }
    await db
      .prepare('UPDATE jobs SET state=?,updated=?,ref=? WHERE id=?')
      .bind(outcome.state, Date.now(), outcome.ref ?? null, row.job_id)
      .run()
  }
}

export async function scheduled(env: Env, now = Date.now()) {
  await env.DB.batch([
    ...queueReminders(env.DB, now),
    expire(env.DB, now),
    env.DB.prepare('DELETE FROM limits WHERE expires<=?').bind(now),
    env.DB.prepare('DELETE FROM quotes WHERE owner IS NULL AND created<?').bind(now - 86400000),
    env.DB.prepare("UPDATE jobs SET state='review' WHERE state='processing' AND updated<?").bind(
      now - 300000,
    ),
  ])
  const rows = await env.DB.prepare(
    "SELECT * FROM orders WHERE status='confirming' AND demo=0 ORDER BY random() LIMIT 4",
  ).all<Row>()
  for (const row of rows.results) await reconcile(env, row)
  await processJobs(env, now)
}
