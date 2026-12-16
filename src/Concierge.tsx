import { useEffect, useRef, useState, type RefObject } from 'react'
import { ArrowRight, SendHorizontal } from 'lucide-react'
import { price, totals, won, type Picked, type Snapshot } from './lib/booking'
import { askGuide } from './api'
import {
  blank,
  greet,
  guideName,
  idleChips,
  respond,
  sample,
  type Chip,
  type Effect,
  type Turn,
} from './lib/concierge'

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
}

export default function Concierge({ v, items, act, book, onSay, input }: Props) {
  const [opening] = useState(() => greet({ now: v.now, taken: v.taken, items }))
  const [log, setLog] = useState<Message[]>(() => opening.say.map((text) => ({ from: 'guide', text })))
  const [chips, setChips] = useState<Chip[]>(opening.chips)
  const [memo, setMemo] = useState(blank)
  const [draft, setDraft] = useState('')
  // Lines the guide is still "typing".
  const [pending, setPending] = useState(0)
  const list = useRef<HTMLDivElement>(null)
  const timers = useRef<number[]>([])
  useEffect(() => () => timers.current.forEach(clearTimeout), [])
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight })
  }, [log, pending, chips])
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
      direct.memo.checkout ||
      direct.effects.some((e) => e.type === 'open' && e.screen === 'checkout')
    )
      return direct
    const reply = await askGuide({
      message: text,
      history: log.slice(-10).map((m) => ({ from: m.from, text: m.text.slice(0, 800) })),
      items,
      memo,
    })
    if (!reply) return rule(text)
    const turn = reply.command ? rule(reply.command) : null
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
      memo: latest.current.memo,
    }
  }
  // Chips are already commands, so they are answered at once.
  async function send(text: string, shown = text, typed = false) {
    if (!text.trim() || pending) return
    setLog((old) => [...old, { from: 'me', text: shown.trim() }])
    setDraft('')
    setChips([])
    setPending(1)
    const turn = typed ? await think(text.trim()) : rule(text)
    if (!alive.current) return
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
  const sum = totals(items.map(price)).total
  return (
    <aside className="chat" aria-label={guideName + '와 예약 상담'}>
      <div className="chatHead">
        <span className="face" aria-hidden="true" />
        <div>
          <b>{guideName}</b>
          <small>로비 안내 · 예약 도우미</small>
        </div>
      </div>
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
      {chips.length > 0 && (
        <div className="chips">
          {chips.map((c) => (
            <button key={c.label} onClick={() => send(c.send, c.label)}>
              {c.label}
            </button>
          ))}
        </div>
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
