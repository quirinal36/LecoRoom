import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Cpu, MapPin, MessageCircle, Monitor, X } from 'lucide-react'
import {
  cancellable,
  kstDay,
  open,
  periods,
  plan,
  price,
  proofs,
  bookable,
  shift,
  slotKey,
  statuses,
  won,
  type Order,
  type Period,
  type Room,
  type Slot,
  type Snapshot,
} from './lib/booking'
import { api, errorText } from './api'
import { DetailRows } from './Forms'
import { company, venue } from './lib/company'
import { courseInfo } from './lib/courses'

export function Directions() {
  return (
    <>
      <b>{company.service}</b>
      <p>{venue.address}</p>
      <p className="parkingInfo">
        <strong>주차 안내</strong>
        {venue.parking}
      </p>
      <iframe
        className="venueMap"
        title={company.service + ' 위치 지도'}
        src={`https://www.google.com/maps?q=${venue.coordinates}&hl=ko&z=18&output=embed`}
        referrerPolicy="no-referrer-when-downgrade"
      />
      <a
        className="primary"
        href={`https://map.kakao.com/link/to/${encodeURIComponent(company.service)},${venue.coordinates}`}
        target="_blank"
        rel="noopener noreferrer"
      >
        <MapPin size={18} /> 카카오맵으로 길찾기
      </a>
    </>
  )
}

export function Dialog({
  close,
  title,
  children,
  suspended = false,
}: {
  close?: () => void
  title: string
  children: ReactNode
  suspended?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const el = ref.current!
    // A native modal makes the provider's iframe outside the React root inert.
    // Keep the form mounted, but leave the top layer while Toss controls the page.
    if (suspended) {
      const root = document.getElementById('root')!
      root.inert = true
      return () => {
        root.inert = false
      }
    }
    el.showModal()
    return () => el.close()
  }, [suspended])
  return (
    <dialog
      ref={ref}
      aria-labelledby="modalTitle"
      onCancel={(e) => {
        e.preventDefault()
        close?.()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close?.()
      }}
    >
      <div className="dialogBody">
        <div className="row dialogTitle">
          <h2 id="modalTitle">{title}</h2>
          <button onClick={close} disabled={!close} aria-label="닫기">
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

export function Login({ v, done }: { v: Snapshot; done: () => Promise<void> }) {
  const [error, setError] = useState('')
  async function login(provider: 'google' | 'kakao' | 'local') {
    try {
      if (provider === 'local') {
        await api('/local-login', {})
        await done()
        return
      }
      const { url } = await api<{ url: string }>('/auth/sign-in/social', {
        provider,
        callbackURL: location.origin + '/resume',
        errorCallbackURL: location.origin + '/login-error',
      })
      location.assign(url)
    } catch (err) {
      setError(errorText(err))
    }
  }
  return (
    <>
      <p>로그인하면 선택한 일정과 견적 정보로 예약을 이어갈 수 있어요.</p>
      <button className="kakao full" disabled={v.demo || !v.providers.kakao} onClick={() => login('kakao')}>
        <MessageCircle size={19} fill="currentColor" />
        카카오로 시작하기
      </button>
      <button
        className="outline full"
        disabled={v.demo || !v.providers.google}
        onClick={() => login('google')}
      >
        <b className="blue">G</b> Google로 로그인
      </button>
      {v.demo ? (
        <>
          <button className="primary full" onClick={() => login('local')}>
            로컬 테스트 로그인
          </button>
          <p className="demoNote">테스트 계정으로 예약과 운영자 화면을 확인할 수 있습니다.</p>
        </>
      ) : (
        !v.providers.google && !v.providers.kakao && <p>간편 로그인 설정을 준비 중입니다.</p>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </>
  )
}
export function Guide({ close }: { close: () => void }) {
  return (
    <>
      <div className="features">
        <p>
          <MapPin />
          전북 혁신도시 · 렛츠코딩라운지
        </p>
        <p>
          <Monitor />
          A실 최대 15명 · 1인 1PC
        </p>
        <p>
          <Cpu />
          AMD 3400급 · RAM 16GB · SSD 512GB
        </p>
      </div>
      <p>영상 편집, AI 음악 생성, Blender 3D 작업, Unity와 Roblox를 활용한 게임 제작 실습이 가능합니다.</p>
      <p>실습실 장비는 대관료에 포함되어 추가 비용이 없습니다. 장비만 따로 대여할 수는 없습니다.</p>
      <h3>호실별 대관료</h3>
      <table>
        <thead>
          <tr>
            <th>구간</th>
            <th>평일</th>
            <th>토요일</th>
            <th>일요일</th>
          </tr>
        </thead>
        <tbody>
          {bookable.flatMap((room) =>
            periods.map((period) => (
              <tr key={room + period}>
                <th>
                  {room}실 {plan[period].name}
                  <small>{plan[period].hours}</small>
                </th>
                {['2026-12-18', '2026-12-19', '2026-12-20'].map((day) => {
                  const s = { day, period, room }
                  return <td key={day}>{open(s) ? won(price(s).total) : '—'}</td>
                })}
              </tr>
            )),
          )}
        </tbody>
      </table>
      <p className="notice">
        부가세 포함 금액입니다. 토·일요일 10% 할인을 적용하며 연속 이용 할인은 없습니다. 나잇은 현재 운영하지
        않습니다.
      </p>
      <h3>AI 강의 추가</h3>
      <p>{courseInfo}</p>
      <button className="primary full" onClick={close}>
        예약 일정 선택하기
      </button>
    </>
  )
}

const jobLabels: Record<string, string> = {
  demo: '테스트',
  test: '테스트',
  review: '확인 필요',
  accepted: '접수',
  issued: '발급',
  draft: '임시저장 · 담당자 확인 대기',
  unknown: '발급 결과 확인 중',
  sending: '국세청 전송 중',
  sent: '국세청 전송 완료',
  test_sent: '테스트 전송 완료',
  send_failed: '국세청 전송 실패 · 확인 필요',
  revoked: '발급 취소',
  pending: '대기',
  processing: '처리 중',
  failed: '실패',
  skipped: '건너뜀',
}
const jobKinds: Record<string, string> = {
  solapi: '예약 알림',
  remind7: '7일 전 알림',
  remind1: '1일 전 알림',
  barobill: '전자세금계산서',
}
const barobillModes: Record<string, string> = {
  demo: '로컬 데모에서는 바로빌을 호출하지 않습니다.',
  disabled: '연동이 꺼져 있습니다. 세금계산서 신청 건은 별도 확인이 필요합니다.',
  incomplete: '공급자 정보, 연동인증키, 결제 환경과 테스트 수신 주소를 확인해 주세요.',
  'test-draft': '테스트 서버 · 임시저장',
  'live-draft': '운영 서버 · 임시저장',
  test: '테스트 서버 · 자동발급',
  'live-on-use': '운영 서버 · 자동발급',
}
function BarobillCheck() {
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  async function check() {
    setBusy(true)
    try {
      const data = await api<{
        mode: string
        certificate?: boolean | null
        expires?: string | null
        balance?: number | null
      }>('/admin/barobill/check', {})
      const details = [barobillModes[data.mode]]
      if (data.certificate !== undefined) {
        details.push(
          data.certificate === true
            ? '인증서 사용 가능'
            : data.certificate === false
              ? '인증서 확인 필요'
              : '인증서 조회 실패',
        )
        if (data.expires) details.push('만료일 ' + data.expires)
        details.push(data.balance == null ? '잔액 조회 실패' : '잔액 ' + won(data.balance))
      }
      setStatus(details.join(' · '))
    } catch (error) {
      setStatus(errorText(error))
    } finally {
      setBusy(false)
    }
  }
  return (
    <section>
      <h3>전자세금계산서</h3>
      <button className="outline full" disabled={busy} onClick={check}>
        {busy ? '조회 중…' : '바로빌 연결 · 인증서 · 잔액 확인'}
      </button>
      {status && (
        <p className="notice" role="status">
          {status}
        </p>
      )}
    </section>
  )
}

export function History({
  v,
  admin,
  refresh,
  day,
}: {
  v: Snapshot
  admin: boolean
  refresh: () => void
  day: string
}) {
  const [orders, setOrders] = useState<Order[]>(),
    [blocks, setBlocks] = useState<Slot[]>([])
  const [date, setDate] = useState(day),
    [room, setRoom] = useState<Room>('A'),
    [period, setPeriod] = useState<Period>('day')
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  const item = { day: date, room, period }
  const blocked = blocks.some((s) => slotKey(s) === slotKey(item))
  async function load() {
    if (admin) {
      const data = await api<{ orders: Order[]; blocks: Slot[] }>('/admin')
      setOrders(data.orders)
      setBlocks(data.blocks)
    } else setOrders(await api<Order[]>('/orders'))
  }
  useEffect(() => {
    load().catch((err) => setError(errorText(err)))
  }, [admin])
  async function update(path: string, data: unknown) {
    setError('')
    setBusy(true)
    try {
      await api(path, data)
      await load()
      refresh()
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      {admin && (
        <>
          <h3>내부 수업 · 휴무 관리</h3>
          <div className="blockForm">
            <input
              aria-label="차단 날짜"
              type="date"
              value={date}
              min={kstDay(v.now)}
              max={shift(kstDay(v.now), 60)}
              onChange={(e) => setDate(e.target.value)}
            />
            <select aria-label="차단 호실" value={room} onChange={(e) => setRoom(e.target.value as Room)}>
              {bookable.map((r) => (
                <option key={r} value={r}>
                  {r}실
                </option>
              ))}
            </select>
            <select
              aria-label="차단 구간"
              value={period}
              onChange={(e) => setPeriod(e.target.value as Period)}
            >
              {periods.map((p) => (
                <option key={p} value={p}>
                  {plan[p].name}
                </option>
              ))}
            </select>
          </div>
          <button
            className="outline full"
            disabled={busy || !date || !open(item)}
            onClick={() => update('/admin/blocks', { item, blocked: !blocked })}
          >
            {blocked ? '차단 해제' : open(item) ? '선택한 구간 차단' : '운영하지 않는 구간'}
          </button>
          {blocks
            .filter((b) => b.day >= kstDay(v.now))
            .map((b) => (
              <p className="row" key={slotKey(b)}>
                {b.day} {b.room}실 {plan[b.period].name}
                <button
                  className="minor"
                  disabled={busy}
                  onClick={() => update('/admin/blocks', { item: b, blocked: false })}
                >
                  해제
                </button>
              </p>
            ))}
          <BarobillCheck />
          <h3>최근 주문</h3>
        </>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {!orders && !error && <p>불러오는 중…</p>}
      {orders?.length === 0 && <p className="notice">아직 예약 내역이 없습니다.</p>}
      {orders?.map((o) => (
        <article className="order" key={o.id}>
          <div className="row">
            <strong className="blue">{statuses[o.status]}</strong>
            <small>{o.id}</small>
          </div>
          <DetailRows lines={o.lines} />
          <p className="row">
            {proofs[o.proof]} <b>{won(o.amount)}</b>
          </p>
          {o.jobs?.map((j) => (
            <div key={j.kind}>
              <small>
                {jobKinds[j.kind]} · {jobLabels[j.state] ?? '확인 필요'}
                {admin && j.mode?.startsWith('test') && ' (테스트)'}
              </small>
              {admin && j.kind === 'barobill' && j.state === 'draft' && j.mode && (
                <p className="notice">
                  바로빌 세금계산서 → 임시보관함에서 주문번호와 금액을 확인한 뒤 발급해 주세요.{' '}
                  <a
                    className="textButton"
                    target="_blank"
                    rel="noreferrer"
                    href={
                      j.mode === 'test-draft'
                        ? 'https://test.barobill.co.kr/'
                        : 'https://www.barobill.co.kr/main/'
                    }
                  >
                    {j.mode === 'test-draft' ? '테스트 바로빌 열기' : '바로빌 열기'}
                  </a>
                </p>
              )}
              {admin && j.approval && <small>국세청 승인번호 {j.approval}</small>}
              {admin && j.state === 'send_failed' && j.result && <small>전송 결과 코드 {j.result}</small>}
            </div>
          ))}
          {o.receipt && (
            <a className="textButton" target="_blank" rel="noreferrer" href={o.receipt}>
              결제 영수증
            </a>
          )}
          {!admin && o.status === 'confirmed' && !cancellable(o.lines, v.now) && (
            <small>이용일 당일부터는 취소와 환불이 불가능합니다.</small>
          )}
          {!admin && (o.status === 'held' || (o.status === 'confirmed' && cancellable(o.lines, v.now))) && (
            <button
              className="textButton"
              disabled={busy}
              onClick={() => {
                if (
                  window.confirm(
                    v.demo
                      ? '테스트 예약을 취소할까요?'
                      : o.status === 'held'
                        ? '임시 확보를 해제할까요?'
                        : '운영자에게 취소 검토를 요청할까요?',
                  )
                )
                  update('/orders/' + o.id + '/cancel', {})
              }}
            >
              {o.status === 'held' ? '결제 대기 취소' : v.demo ? '테스트 예약 취소' : '취소 신청'}
            </button>
          )}
        </article>
      ))}
    </>
  )
}
