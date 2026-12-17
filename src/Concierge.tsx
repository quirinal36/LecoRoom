import { useEffect, useRef, useState, type RefObject } from 'react'
import { ArrowRight, ChevronDown, ChevronUp, Pause, SendHorizontal } from 'lucide-react'
import { price, totals, won, type Picked, type Snapshot } from './lib/booking'
import { askGuide } from './api'
import type { Ride } from './tour/useScrollTour'
import {
  answerOf,
  asksRestroomCode,
  closing,
  greet,
  guideName,
  idleChips,
  inviteChips,
  invites,
  resumeInvite,
  respond,
  sample,
  tourChip,
  type Chip,
  type Effect,
  type Turn,
} from './lib/concierge'

// How long a visitor lingers before the guide asks about the tour, and before she asks again.
const patience = 12000
const repeat = 20000
export const isInvite = (text?: string) => !!text && (invites.includes(text) || text === resumeInvite)

type Message = { from: 'guide' | 'me'; text: string }
interface Props {
  v: Snapshot
  items: Picked[]
  // Carries out what the guide decided: fill the cart, open a screen, move the tour.
  act: (effect: Effect) => void
  book: () => void
  // The guide's latest line, for the speech bubble in the room.
  onSay: (text: string) => void
  input: RefObject<HTMLInputElement | null>
  ride: Ride
  // The room is on screen with nothing over it.
  present: boolean
  // The guide's words already hang over her head.
  bubbled: boolean
  // Lets a button in the room answer for the visitor.
  reply: RefObject<((text: string, shown: string) => void) | null>
  stop: () => void
}

export default function Concierge({
  v,
  items,
  act,
  book,
  onSay,
  input,
  ride,
  present,
  bubbled,
  reply,
  stop,
}: Props) {
  const [opening] = useState(() => greet({ now: v.now, taken: v.taken, items }))
  const [log, setLog] = useState<Message[]>(() => opening.say.map((text) => ({ from: 'guide', text })))
  const [chips, setChips] = useState<Chip[]>(opening.chips)
  const [memo, setMemo] = useState(opening.memo)
  // Folded, the chat is a line and a field, and leaves the room in view.
  const [open, setOpen] = useState(false)
  const [asked, setAsked] = useState(0)
  const [draft, setDraft] = useState('')
  // Lines the guide is still "typing".
  const [pending, setPending] = useState(0)
  const list = useRef<HTMLDivElement>(null)
  const timers = useRef<number[]>([])
  useEffect(() => () => timers.current.forEach(clearTimeout), [])
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight })
  }, [log, pending, chips, open])
  // The cart and the chat as they are now, for an answer that arrives later.
  const latest = useRef({ v, items, memo, log, act })
  latest.current = { v, items, memo, log, act }
  const alive = useRef(true)
  useEffect(() => () => void (alive.current = false), [])
  const rule = (text: string) => {
    const { v, items, memo } = latest.current
    return respond(text, { now: v.now, taken: v.taken, items, memo })
  }
  // A typed message goes to the AI guide. What it wants done is a command for the rule-based
  // guide, which alone decides dates, prices and the cart, and also answers when the AI cannot.
  async function think(text: string): Promise<Turn> {
    const { items, memo, log } = latest.current
    const direct = rule(text)
    if (
      v.demo ||
      asksRestroomCode(text) ||
      (memo.tour && answerOf(text)) ||
      direct.effects.some((e) => e.type === 'autotour') ||
      direct.memo.checkout ||
      direct.effects.some((e) => e.type === 'open' && (e.screen === 'checkout' || e.screen === 'directions'))
    )
      return direct
    const reply = await askGuide({
      message: text,
      history: log
        .slice(-10)
        .filter((m) => !asksRestroomCode(m.text))
        .map((m) => ({ from: m.from, text: m.text.slice(0, 800) })),
      items,
      memo,
    })
    if (!reply) return rule(text)
    const turn = reply.command && !asksRestroomCode(reply.command) ? rule(reply.command) : null
    if (turn && !turn.missed) return turn
    if (!reply.say) return rule(text)
    const say = reply.say
      .split(/\n+/)
      .map((line) => line.trim())
      .filter(Boolean)
    return {
      say: say.length > 3 ? [say.join('\n')] : say,
      chips: idleChips(latest.current.items),
      effects: [],
      // The AI may have asked about the tour in its own words.
      memo: { ...latest.current.memo, tour: /(둘러|구경)[^?]*\?\s*$/.test(reply.say) },
    }
  }
  // Chips are already commands, so they are answered at once.
  async function send(text: string, shown = text, typed = false) {
    if (!text.trim() || pending) return
    setLog((old) => [...old, { from: 'me', text: shown.trim() }])
    setDraft('')
    setChips([])
    setPending(1)
    if (typed) setOpen(true)
    const turn = typed ? await think(text.trim()) : rule(text)
    if (!alive.current) return
    // The chat steps aside for the walk.
    if (turn.effects.some((e) => e.type === 'autotour')) setOpen(false)
    setMemo(turn.memo)
    setPending(turn.say.length)
    turn.effects.forEach(latest.current.act)
    // The page follows at once; the guide's answer arrives a line at a time.
    turn.say.forEach((line, i) =>
      timers.current.push(
        window.setTimeout(
          () => {
            setLog((old) => [...old, { from: 'guide', text: line }])
            setPending((n) => n - 1)
            if (i < turn.say.length - 1) return
            onSay(line)
            setChips(turn.chips)
          },
          420 * (i + 1),
        ),
      ),
    )
  }
  reply.current = (text, shown) => void send(text, shown)
  // Ask again whenever the visitor lingers, but never in the middle of a booking.
  const idle =
    present &&
    !ride.playing &&
    ride.at !== 'end' &&
    !draft &&
    !pending &&
    !items.length &&
    !memo.days.length &&
    !memo.periods.length &&
    !memo.checkout
  useEffect(() => {
    if (!idle) return
    const timer = setTimeout(
      () => {
        setAsked(asked + 1)
        if (document.hidden) return
        const text = ride.at === 'start' ? invites[(asked + 1) % invites.length] : resumeInvite
        // A question still standing is replaced, so the log does not fill up with it.
        setLog((old) => [...(isInvite(old.at(-1)?.text) ? old.slice(0, -1) : old), { from: 'guide', text }])
        setMemo((old) => ({ ...old, tour: true }))
        setChips(inviteChips)
        onSay(text)
      },
      open || isInvite(log.at(-1)?.text) ? repeat : patience,
    )
    return () => clearTimeout(timer)
  }, [idle, open, ride.at, asked, log.length])
  // Where the walk ends, point to what comes next on the page.
  useEffect(() => {
    if (ride.at !== 'end' || items.length) return
    const text = closing.say
    setLog((old) => (old.at(-1)?.text === text ? old : [...old, { from: 'guide', text }]))
    setMemo((old) => ({ ...old, tour: false }))
    setChips(closing.chips)
    onSay(text)
  }, [ride.at])
  const last = log.findLast((m) => m.from === 'guide')
  // The question over her head has its own yes.
  const offered = bubbled && !open ? chips.filter((c) => c.label !== tourChip.label) : chips
  const sum = totals(items.map(price)).total
  return (
    <aside className={'chat' + (open ? ' open' : '')} aria-label={guideName + '와 예약 상담'}>
      {(open || !bubbled || pending > 0) && (
        <div className="chatHead">
          <span className="face" aria-hidden="true" />
          <div aria-live={open ? undefined : 'polite'}>
            <b>{guideName}</b>
            <small>{open ? '로비 안내 · 예약 도우미' : pending > 0 ? '…' : last?.text}</small>
          </div>
          <button
            type="button"
            aria-label={open ? '대화 접기' : '대화 펼치기'}
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {open ? <ChevronDown size={18} /> : <ChevronUp size={18} />}
          </button>
        </div>
      )}
      {open && (
        <div className="chatLog" ref={list} role="log" aria-live="polite">
          {log.map((m, i) => (
            <p key={i} className={m.from}>
              {m.text}
            </p>
          ))}
          {pending > 0 && (
            <p className="guide typing" aria-label="답변을 쓰는 중">
              <i />
              <i />
              <i />
            </p>
          )}
        </div>
      )}
      {ride.playing ? (
        <div className="chips">
          <button onClick={stop}>
            <Pause size={13} /> 투어 멈추기
          </button>
        </div>
      ) : (
        offered.length > 0 && (
          <div className="chips">
            {offered.map((c) => (
              <button key={c.label} onClick={() => send(c.send, c.label)}>
                {c.label}
              </button>
            ))}
          </div>
        )
      )}
      {items.length > 0 && (
        <div className="chatCart">
          <span>
            선택 {items.length}건 <b>{won(sum)}</b>
          </span>
          <button onClick={book}>
            예약·결제 <ArrowRight size={15} />
          </button>
        </div>
      )}
      <form
        className="chatForm"
        onSubmit={(e) => {
          e.preventDefault()
          send(draft, draft, true)
        }}
      >
        <input
          ref={input}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={'예: ' + sample(v.now, v.taken)}
          aria-label={guideName + '에게 메시지 보내기'}
          maxLength={120}
          autoComplete="off"
          enterKeyHint="send"
        />
        <button aria-label="보내기" disabled={!draft.trim() || pending > 0}>
          <SendHorizontal size={18} />
        </button>
      </form>
    </aside>
  )
}
