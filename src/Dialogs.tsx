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
  pending: '대기',
  processing: '처리 중',
  failed: '실패',
  skipped: '건너뜀',
}
const jobKinds: Record<string, string> = {
  solapi: '예약 알림',
  remind7: '7일 전 알림',
  remind1: '1일 전 알림',
  barobill: '바로빌',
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
            <small key={j.kind}>
              {jobKinds[j.kind]} · {jobLabels[j.state]}　
            </small>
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
