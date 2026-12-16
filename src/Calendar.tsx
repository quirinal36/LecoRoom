import { useState } from 'react'
import {
  CalendarDays,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  TicketPercent,
} from 'lucide-react'
import {
  dateLabel,
  days,
  kstDay,
  periods,
  rooms,
  shift,
  unavailable,
  weekday,
  type Picked,
  type Snapshot,
} from './lib/booking'

export const hasTime = (v: Snapshot, day: string) =>
  rooms.some((room) => periods.some((period) => !unavailable({ room, period, day }, v.now, v.taken)))

interface Props {
  v: Snapshot
  day: string
  // Last day of a selected period, or '' when a single day is selected.
  until: string
  onDay: (d: string) => void
  items: Picked[]
}
export default function Calendar({ v, day, until, onDay, items }: Props) {
  const today = kstDay(v.now),
    end = shift(today, 60)
  const [month, setMonth] = useState(day.slice(0, 7))
  const first = month + '-01'
  const next = shift(first, 32).slice(0, 7),
    prev = shift(first, -1).slice(0, 7)
  const cells = weekday(first) + Number(shift(next + '-01', -1).slice(-2))
  const [year, m] = month.split('-')
  return (
    <section className="panel cal">
      <h2>
        <CalendarDays />
        날짜 선택
      </h2>
      <div className="month">
        <button aria-label="이전 달" disabled={prev < today.slice(0, 7)} onClick={() => setMonth(prev)}>
          <ChevronLeft />
        </button>
        <strong>
          {year}년 {Number(m)}월
        </strong>
        <button aria-label="다음 달" disabled={next > end.slice(0, 7)} onClick={() => setMonth(next)}>
          <ChevronRight />
        </button>
      </div>
      <div className="week">
        {days.map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      <div className="dates">
        {Array.from({ length: Math.ceil(cells / 7) * 7 }, (_, i) => {
          const value = shift(first, i - weekday(first))
          if (!value.startsWith(month)) return <span key={i} />
          const free = hasTime(v, value)
          const has = items.some((s) => s.day === value)
          const inside = value > day && value < until
          return (
            <button
              key={i}
              disabled={!free}
              aria-pressed={value === day || value === until}
              aria-current={value === today ? 'date' : undefined}
              onClick={() => onDay(value)}
              aria-label={
                dateLabel(value, true) +
                (inside ? ' 선택한 기간' : '') +
                (has ? ' 선택한 일정 있음' : '') +
                (free ? '' : ' 예약 불가')
              }
              className={(has ? 'has' : '') + (inside ? ' in' : '')}
            >
              {Number(value.slice(-2))}
            </button>
          )
        })}
      </div>
      <div className="legend">
        <span>
          <i />
          오늘
        </span>
        <span>
          <i />
          선택일
        </span>
        <span>
          <i />
          예약 불가
        </span>
      </div>
      <div className="calNotes">
        <p>
          <TicketPercent size={17} />
          토·일요일은 대관료 10% 할인
        </p>
        <p>
          <CalendarRange size={16} />
          날짜를 이어서 하나 더 누르면 그날까지 기간 선택
        </p>
        <p>
          <CircleHelp size={16} />
          오늘부터 {dateLabel(end)}까지 예약 가능
        </p>
      </div>
    </section>
  )
}
