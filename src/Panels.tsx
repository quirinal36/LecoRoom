import { useState } from 'react'
import {
  ArrowRight,
  Check,
  CircleCheck,
  Clock3,
  FileText,
  Info,
  Minus,
  Moon,
  Plus,
  ReceiptText,
  Sun,
  Sunset,
  Users,
  X,
} from 'lucide-react'
import {
  capacity,
  dateLabel,
  periods,
  plan,
  price,
  rooms,
  slotKey,
  totals,
  unavailable,
  weekend,
  won,
  type Line,
  type Picked,
  type Room,
  type Snapshot,
} from './lib/booking'
const icons = { night: Moon, day: Sun, evening: Sunset }
export function Slots({
  v,
  day,
  items,
  change,
}: {
  v: Snapshot
  day: string
  items: Picked[]
  change: (a: Picked[]) => void
}) {
  const [count, setCount] = useState({ A: 1, B: 1 })
  function changeCount(room: Room, n: number) {
    setCount({ ...count, [room]: n })
    if (items.some((s) => s.day === day && s.room === room))
      change(items.map((s) => (s.day === day && s.room === room ? { ...s, people: n } : s)))
  }
  return (
    <section className="panel slots">
      <div className="row">
        <h2>
          <Clock3 />
          실습실 및 시간 선택
        </h2>
        <span className="date">{dateLabel(day)}</span>
      </div>
      {rooms.map((room) => {
        const n = items.find((l) => l.day === day && l.room === room)?.people ?? count[room]
        return (
          <div key={room} className="room" id={'room-' + room} tabIndex={-1}>
            <div className="row roomHead">
              <div className="roomName">
                <b>{room}실</b>
                <span>
                  <Users size={14} />
                  최대 {capacity[room]}명
                </span>
              </div>
              <div className="stepper">
                <button
                  aria-label={room + '실 인원 줄이기'}
                  disabled={n <= 1}
                  onClick={() => changeCount(room, n - 1)}
                >
                  <Minus />
                </button>
                <strong aria-label={room + '실 이용 인원'}>{n}명</strong>
                <button
                  aria-label={room + '실 인원 늘리기'}
                  disabled={n >= capacity[room]}
                  onClick={() => changeCount(room, n + 1)}
                >
                  <Plus />
                </button>
              </div>
            </div>
            {periods.map((period) => {
              const item = { room, day, period, people: n },
                key = slotKey(item),
                Icon = icons[period]
              const picked = items.some((s) => slotKey(s) === key)
              const blocked = unavailable(item, v.now, v.taken)
              return (
                <button
                  key={period}
                  className={'slot ' + period}
                  aria-pressed={picked}
                  aria-label={[
                    room + '실',
                    plan[period].name,
                    plan[period].hours,
                    blocked || won(price(item).total),
                  ].join(' ')}
                  disabled={!!blocked && !picked}
                  onClick={() => change(picked ? items.filter((s) => slotKey(s) !== key) : [...items, item])}
                >
                  <Icon className="timeIcon" />
                  <strong>{plan[period].name}</strong>
                  <span>{plan[period].hours}</span>
                  <b>{blocked || won(price(item).total)}</b>
                  <i>{picked && <Check size={12} strokeWidth={3.5} />}</i>
                </button>
              )
            })}
          </div>
        )
      })}
      <div className="priceInfo">
        <Info size={15} />
        {weekend(day)
          ? '주말 할인 10%와 부가세가 반영된 금액입니다.'
          : '부가세 포함 금액이며, 여러 구간을 선택할 수 있어요.'}
      </div>
    </section>
  )
}

export function Summary({
  lines,
  stale,
  remove,
  reset,
  quote,
  book,
}: {
  lines: Line[]
  stale: boolean
  remove: (l: Line) => void
  reset: () => void
  quote: () => void
  book: () => void
}) {
  const sum = totals(lines),
    disabled = !lines.length || stale
  return (
    <section className="panel summary" id="summary">
      <div className="row">
        <h2>
          <ReceiptText />
          예약 내역 <span className="badge">{lines.length}</span>
        </h2>
        {!!lines.length && (
          <button className="minor" onClick={reset}>
            전체 삭제
          </button>
        )}
      </div>
      {lines.length ? (
        <div className="cart">
          {lines.map((l) => (
            <div className="cartItem" key={slotKey(l)}>
              <div className="row">
                <b>
                  {dateLabel(l.day)} · {l.room}실 {plan[l.period].name}
                </b>
                <button
                  aria-label={dateLabel(l.day) + l.room + '실 ' + plan[l.period].name + ' 삭제'}
                  onClick={() => remove(l)}
                >
                  <X size={16} />
                </button>
              </div>
              <div className="row">
                <span>
                  {plan[l.period].hours} · {l.people}명
                </span>
                <strong>{won(l.total)}</strong>
              </div>
            </div>
          ))}
          {stale && (
            <p role="alert" className="error">
              마감된 일정이 있습니다. 다시 선택해 주세요.
            </p>
          )}
        </div>
      ) : (
        <div className="empty">
          <svg width="73" height="66" viewBox="0 0 76 68" fill="none" aria-hidden="true">
            <g transform="rotate(-9 34 34)">
              <rect
                x="11"
                y="13"
                rx="7"
                width="49"
                height="44"
                fill="#e4ebff"
                stroke="#a1b8fa"
                strokeWidth="2"
              />
              <path d="M11 26h49" stroke="#a1b8fa" strokeWidth="2" />
              <path d="M23 8v10M48 8v10" stroke="#809ef4" strokeWidth="4" strokeLinecap="round" />
              <path
                d="M21 35h4m7 0h4m7 0h4M21 44h4m7 0h4"
                stroke="#a1b8fa"
                strokeWidth="4"
                strokeLinecap="round"
              />
            </g>
            <circle cx="57" cy="48" r="12" stroke="white" strokeWidth="2" fill="#6f91f5" />
            <path d="M57 43v10m-5-5h10" stroke="white" strokeWidth="2" strokeLinecap="round" />
          </svg>
          <p>원하는 날짜와 시간을 선택해 주세요</p>
        </div>
      )}
      <div className="amounts">
        <div className="row">
          기본 대관료 <b>{won(sum.base)}</b>
        </div>
        <div className="row">
          주말 할인{' '}
          <b className={sum.discount ? 'blue' : ''}>
            {sum.discount ? '− ' : ''}
            {won(sum.discount)}
          </b>
        </div>
        <div className="row">
          부가세 (10%) <b>{won(sum.tax)}</b>
        </div>
      </div>
      <div className="row total">
        <b>결제 예정 금액</b>
        <strong aria-live="polite">{won(sum.total)}</strong>
      </div>
      <div className="cartButtons">
        <button className="primary" disabled={disabled} onClick={book}>
          예약하기 <ArrowRight size={18} />
        </button>
        <button className="outline" disabled={disabled} onClick={quote}>
          <FileText size={17} />
          견적서 작성
        </button>
      </div>
      <p className="helper">
        <CircleCheck size={15} />
        로그인 없이 견적서를 받을 수 있어요.
      </p>
      <div className="mobileBar">
        <a href="#summary">
          <small>선택 {lines.length}건</small>
          <strong>{won(sum.total)}</strong>
        </a>
        <button className="outline" disabled={disabled} onClick={quote}>
          견적서
        </button>
        <button className="primary" disabled={disabled} onClick={book}>
          예약하기
        </button>
      </div>
    </section>
  )
}
