import { useState, type FormEvent, type ReactNode } from 'react'
import { ArrowRight, CheckCircle2, Download, Mail, Printer } from 'lucide-react'
import { api, errorText } from './api'
import { usesWidgets } from './payment'
import {
  dateLabel,
  kstDay,
  plainItems,
  courseSubtotal,
  plan,
  proofs,
  slotKey,
  subject,
  totals,
  won,
  type Checkout,
  type Company,
  type Line,
  type Proof,
  type Quote,
  type Snapshot,
} from './lib/booking'

const fields = [
  ['company', '사업자명', '기관명 또는 상호', 60],
  ['businessNo', '사업자등록번호', '000-00-00000', 12],
  ['contact', '담당자 이름', '성함', 30],
  ['phone', '전화번호', '휴대전화 또는 유선전화', 20],
  ['email', '이메일 주소', 'name@company.kr', 120],
] as const
function CompanyFields({ buyer }: { buyer?: Company }) {
  return (
    <div className="formGrid">
      {fields.map(([id, label, tip, max]) => (
        <label key={id} className={id === 'email' ? 'wide' : ''}>
          {label}
          <input
            required
            name={id}
            type={id === 'email' ? 'email' : id === 'phone' ? 'tel' : 'text'}
            placeholder={tip}
            maxLength={max}
            defaultValue={buyer?.[id]}
            inputMode={id === 'businessNo' ? 'numeric' : undefined}
            pattern={
              id === 'businessNo'
                ? '[0-9]{3}-?[0-9]{2}-?[0-9]{5}'
                : id === 'phone'
                  ? '[0-9 \\-]{8,20}'
                  : undefined
            }
            title={id === 'businessNo' ? '사업자등록번호 10자리를 입력해 주세요.' : undefined}
          />
        </label>
      ))}
    </div>
  )
}
function readCompany(data: FormData) {
  return Object.fromEntries(fields.map(([key]) => [key, String(data.get(key)).trim()])) as Company
}
function AsyncForm({
  onSubmit,
  children,
  button,
  disabled,
}: {
  onSubmit: (data: FormData) => Promise<void>
  children: ReactNode
  button: ReactNode
  disabled?: boolean
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    setError('')
    setBusy(true)
    try {
      await onSubmit(new FormData(e.currentTarget))
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <form onSubmit={submit}>
      {children}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <button className="primary full" disabled={busy || disabled}>
        {busy ? '처리 중…' : button}
      </button>
    </form>
  )
}
export function CompanyForm({
  lines,
  quote,
  done,
}: {
  lines: Line[]
  quote?: Quote
  done: (q: Quote) => void
}) {
  return (
    <AsyncForm
      button="견적서 생성"
      onSubmit={async (data) => {
        done(await api<Quote>('/quotes', { items: plainItems(lines), company: readCompany(data) }))
      }}
    >
      <div className="bill row">
        <b>선택한 일정 {lines.length}건</b>
        <strong>{won(totals(lines).total)}</strong>
      </div>
      <p>견적서에 표시할 정보를 입력해 주세요. 예약 시 전자세금계산서 신청에도 사용할 수 있습니다.</p>
      <CompanyFields buyer={quote?.company} />
      <p className="notice">견적서 작성만으로 일정이 확보되지는 않습니다.</p>
    </AsyncForm>
  )
}
export function DetailRows({ lines }: { lines: Line[] }) {
  return (
    <div className="detailRows">
      {lines.map((l) => (
        <div key={slotKey(l)} className="row">
          <span>
            {l.day} · {l.room}실 {plan[l.period].name}
            <small>
              {plan[l.period].hours}
              {l.discount ? ' · 주말 10% 할인' : ''}
            </small>
            {l.courseTitle && <small>+ {l.courseTitle} · 6시간</small>}
          </span>
          <b>{won(l.total)}</b>
        </div>
      ))}
    </div>
  )
}
export function QuoteSheet({
  q,
  book,
  edit,
  email,
}: {
  q: Quote
  book: () => void
  edit: () => void
  email: () => void
}) {
  const sum = totals(q.lines),
    tuition = courseSubtotal(q.lines),
    buyer = q.company
  return (
    <>
      <div className="quoteSheet">
        <p className="row">
          <span>{q.id}</span>
          {dateLabel(kstDay(q.created), true)}
        </p>
        <h3>{buyer.company} 귀중</h3>
        <p>
          사업자등록번호 {buyer.businessNo}
          <br />
          {buyer.contact} · {buyer.phone} · {buyer.email}
        </p>
        <p>공급자　주식회사 렛츠코딩</p>
        <DetailRows lines={q.lines} />
        <p className="row">
          기본 대관료 <b>{won(sum.base)}</b>
        </p>
        {tuition > 0 && (
          <p className="row">
            강의료 <b>{won(tuition)}</b>
          </p>
        )}
        <p className="row">
          주말 할인{' '}
          <b>
            {sum.discount ? '− ' : ''}
            {won(sum.discount)}
          </b>
        </p>
        <p className="row">
          공급가액 <b>{won(sum.net)}</b>
        </p>
        <p className="row">
          부가세 <b>{won(sum.tax)}</b>
        </p>
        <div className="bill row">
          <b>총 견적금액</b>
          <strong>{won(sum.total)}</strong>
        </div>
        <p className="notice">{q.demo ? '테스트용 문서입니다. ' : ''}결제 후 예약이 확정됩니다.</p>
      </div>
      <div className="actions">
        <button className="outline" onClick={() => window.print()}>
          <Printer />
          인쇄
        </button>
        <a className="outline" href={'/api/quotes/' + q.id + '/pdf'} download>
          <Download />
          PDF 저장
        </a>
        <button className="outline" onClick={email}>
          <Mail />
          이메일 전송
        </button>
      </div>
      <button className="primary full" onClick={book}>
        이 견적으로 예약하기 <ArrowRight size={17} />
      </button>
      <button className="textButton" onClick={edit}>
        정보 수정 후 새 견적서 작성
      </button>
    </>
  )
}
export function MailForm({ q, v, back }: { q: Quote; v: Snapshot; back: () => void }) {
  const [sent, setSent] = useState(false)
  if (sent)
    return (
      <div className="success">
        <CheckCircle2 />
        <h3>{v.demo ? '테스트 전송 완료' : '이메일 전송 접수'}</h3>
        <p>
          {v.demo ? '실제 이메일은 보내지 않았습니다.' : q.company.email + ' 주소로 전송을 요청했습니다.'}
        </p>
        <button className="outline full" onClick={back}>
          견적서 보기
        </button>
      </div>
    )
  return (
    <AsyncForm
      button={v.demo ? '이메일 전송 테스트' : '이메일 전송'}
      disabled={!v.demo && !v.email}
      onSubmit={async () => {
        await api('/quotes/' + q.id + '/email', {})
        setSent(true)
      }}
    >
      <p>받는 사람</p>
      <h3>{q.company.email}</h3>
      <p>{subject(q)}</p>
      <a className="outline" download href={'/api/quotes/' + q.id + '/pdf'}>
        <Download size={16} />
        {q.id}.pdf
      </a>
      <p className="notice">
        {v.demo
          ? '로컬 테스트에서는 PDF만 생성하며 메일을 발송하지 않습니다.'
          : v.email
            ? '수신 주소를 확인한 뒤 전송해 주세요.'
            : '이메일 발신 주소를 설정 중입니다. PDF 저장을 이용해 주세요.'}
      </p>
      <button type="button" className="textButton" onClick={back}>
        견적서로 돌아가기
      </button>
    </AsyncForm>
  )
}

export function CheckoutForm({
  lines,
  quote,
  v,
  reserve,
  disabled,
  message,
}: {
  lines: Line[]
  quote?: Quote
  v: Snapshot
  reserve: (body: Checkout) => Promise<void>
  disabled: boolean
  message: string
}) {
  const [proof, setProof] = useState<Proof>(quote ? 'invoice' : 'card')
  const amount = totals(lines).total,
    company = quote?.company
  async function submit(data: FormData) {
    await reserve({
      items: plainItems(lines),
      amount,
      quoteId: quote?.id,
      proof,
      contact: String(data.get('booker')),
      mobile: String(data.get('mobile')),
      agreed: data.get('agreed') === 'on',
      invoice:
        proof === 'invoice'
          ? { ...readCompany(data), ceo: String(data.get('ceo')), address: String(data.get('address')) }
          : undefined,
    })
  }
  return (
    <AsyncForm
      button={won(amount) + ' 예약하고 결제하기'}
      onSubmit={submit}
      disabled={disabled || (!v.demo && !v.paymentKey)}
    >
      {message && (
        <p className="error" role="alert">
          {message}
        </p>
      )}
      <DetailRows lines={lines} />
      <div className="formGrid">
        <label>
          예약 담당자
          <input
            required
            name="booker"
            placeholder="예약 담당자 이름을 입력해 주세요"
            autoComplete="off"
            maxLength={30}
          />
        </label>
        <label>
          알림 수신 휴대전화
          <input
            required
            name="mobile"
            type="tel"
            placeholder="010-0000-0000"
            pattern="01[016789][ \-]?[0-9]{3,4}[ \-]?[0-9]{4}"
            defaultValue={company?.phone.startsWith('01') ? company.phone : ''}
          />
        </label>
        <label className="wide">
          결제수단 및 증빙
          <select value={proof} onChange={(e) => setProof(e.target.value as Proof)}>
            {Object.entries(proofs).map(([key, label]) => (
              <option key={key} value={key}>
                {key === 'card' ? '신용·체크카드' : '계좌이체'} · {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {proof === 'invoice' && (
        <>
          <h3>세금계산서 신청</h3>
          <p>{quote ? '견적서 정보를 불러왔습니다. ' : ''}발급 대상 확인 후 처리합니다.</p>
          <CompanyFields buyer={company} />
          <div className="formGrid">
            <label>
              대표자명
              <input required name="ceo" maxLength={30} />
            </label>
            <label>
              사업장 주소
              <input required name="address" maxLength={130} />
            </label>
          </div>
        </>
      )}
      <p className="notice">
        {v.demo ? '테스트' : '토스페이먼츠'} 결제창에서 결제를 마치면 예약이 확정됩니다. 선택한 일정은 최대
        10분간 확보됩니다.
        {v.paymentKey && usesWidgets(v.paymentKey) && (
          <>
            <br />
            {proof === 'card'
              ? '결제창에서 신용·체크카드를 선택해 주세요.'
              : '실시간 계좌이체를 선택하고 현금영수증은 ' +
                (proof === 'invoice' ? '미발행' : proof === 'expense' ? '지출증빙' : '소득공제') +
                '으로 설정해 주세요.'}
          </>
        )}
      </p>
      <label className="agree">
        <input type="checkbox" name="agreed" required />
        일정과 금액을 확인하고 예약 처리 및 안내를 위한 개인정보 이용에 동의합니다.
      </label>
      {v.demo ? (
        <p className="demoNote">로컬 테스트입니다. 실제 결제·알림·세금계산서 발급은 진행되지 않습니다.</p>
      ) : !v.paymentKey ? (
        <p className="error">결제 서비스 설정을 준비 중입니다.</p>
      ) : null}
    </AsyncForm>
  )
}
