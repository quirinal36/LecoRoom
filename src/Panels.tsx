import {
  ArrowRight,
  Check,
  CircleCheck,
  Clock3,
  FileText,
  GraduationCap,
  Info,
  Moon,
  ReceiptText,
  Sun,
  Sunset,
  Users,
  X,
} from 'lucide-react'
import {
  across,
  between,
  capacity,
  courseSubtotal,
  dateLabel,
  periods,
  plan,
  price,
  bookable,
  slotKey,
  totals,
  unavailable,
  weekend,
  type Slot,
  won,
  type Line,
  type Picked,
  type Snapshot,
} from './lib/booking'
import { courses } from './lib/courses'
const icons = { night: Moon, day: Sun, evening: Sunset }
export function Slots({
  v,
  day,
  until,
  items,
  change,
}: {
  v: Snapshot
  day: string
  until: string
  items: Picked[]
  change: (a: Picked[]) => void
}) {
  const days = until ? between(day, until) : [day]
  const daytime = items.filter((s) => s.period === 'day').sort((a, b) => a.day.localeCompare(b.day))
  const sum = (slots: Slot[]) => won(totals(slots.map(price)).total)
  return (
    <section className="panel slots">
      <div className="row">
        <h2>
          <Clock3 />
          실습실 및 시간 선택
        </h2>
        <span className="date">
          {dateLabel(day)}
          {until && ' – ' + dateLabel(until)}
        </span>
      </div>
      {bookable.map((room) => {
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
            </div>
            {periods.map((period) => {
              const Icon = icons[period]
              // Over a period one button stands for every day that can still be booked.
              const { mine, free } = across(days, room, period, items, v.now, v.taken)
              const picked = !!mine.length && !free.length
              const count = mine.length + free.length
              const hours = plan[period].hours + (until && count ? ' · ' + count + '일' : '')
              const cost = count
                ? sum([...mine, ...free])
                : until
                  ? '예약 불가'
                  : unavailable({ room, day, period }, v.now, v.taken)
              const drop = new Set(mine.map(slotKey))
              return (
                <button
                  key={period}
                  className={'slot ' + period}
                  aria-pressed={picked}
                  aria-label={[room + '실', plan[period].name, hours, cost].join(' ')}
                  disabled={!count}
                  onClick={() =>
                    change(picked ? items.filter((s) => !drop.has(slotKey(s))) : [...items, ...free])
                  }
                >
                  <Icon className="timeIcon" />
                  <strong>{plan[period].name}</strong>
                  <span>{hours}</span>
                  <b>{cost}</b>
                  <i>{picked && <Check size={12} strokeWidth={3.5} />}</i>
                </button>
              )
            })}
          </div>
        )
      })}
      <div className="priceInfo">
        <Info size={15} />
        {until
          ? '기간 중 예약할 수 있는 날이 한 번에 담깁니다. 주말 할인과 부가세가 반영된 금액입니다.'
          : weekend(day)
            ? '주말 할인 10%와 부가세가 반영된 금액입니다.'
            : '부가세 포함 금액이며, 여러 구간을 선택할 수 있어요.'}
      </div>
      <section className="courseOptions" aria-label="강의 추가">
        <div className="row">
          <h3>
            <GraduationCap size={19} /> 강의 추가 <small>선택</small>
          </h3>
          <a href="#courses">강의 소개</a>
        </div>
        <p>
          하루 6시간 · 1~15명 동일 요금
          <br />
          팀당 60만 원 (부가세 포함 66만 원)
        </p>
        {daytime.length ? (
          daytime.map((item) => (
            <label key={slotKey(item)}>
              {dateLabel(item.day)} · 데이
              <select
                value={item.courseId ?? ''}
                onChange={(e) => {
                  const courseId = e.target.value || undefined
                  change(items.map((s) => (s === item ? { ...s, courseId } : s)))
                }}
              >
                <option value="">공간만 대관</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            </label>
          ))
        ) : (
          <small>데이 구간을 선택하면 강의를 추가할 수 있어요.</small>
        )}
      </section>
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
    tuition = courseSubtotal(lines),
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
                <span>{plan[l.period].hours}</span>
                <strong>{won(l.total)}</strong>
              </div>
              {l.courseTitle && <small className="chosenCourse">+ {l.courseTitle} · 6시간</small>}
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
        {tuition > 0 && (
          <div className="row">
            강의료 <b>{won(tuition)}</b>
          </div>
        )}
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
          예약 및 결제 <ArrowRight size={18} />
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
          예약·결제
        </button>
      </div>
    </section>
  )
}
