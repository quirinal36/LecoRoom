import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  CalendarCheck2,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleUserRound,
  Info,
  LogOut,
  Menu,
  Monitor,
  Settings,
  UserRound,
} from 'lucide-react'
import {
  kstDay,
  price,
  shift,
  slotKey,
  starts,
  statuses,
  unavailable,
  won,
  type Order,
  type Picked,
  type Quote,
  type Snapshot,
  bookable,
} from './lib/booking'
import { abandonOrder, api, confirmPayment, errorText } from './api'
import { paymentCancelled, paymentFailed } from './payment'
import CheckoutDialog from './Checkout'
import Calendar, { hasTime } from './Calendar'
import { Slots, Summary } from './Panels'
import { CompanyForm, DetailRows, MailForm, QuoteSheet } from './Forms'
import { Dialog, Directions, Guide, History, Login } from './Dialogs'
import Concierge, { isInvite } from './Concierge'
import { invites, tourChip, type Effect } from './lib/concierge'
import Loader from './Loader'
import guideModel from './tour/guide.glb?url'
import guideIdle from './tour/guide-idle.mp4?url'
import guideWave from './tour/guide-wave.mp4?url'
import guideTalk from './tour/guide-talk.mp4?url'
import type { Remote } from './tour/Tour'
import type { Ride } from './tour/useScrollTour'
import Courses from './Courses'
import { Footer, Privacy, Terms } from './Policy'
import './style.css'
const BookingTour = lazy(() =>
  import('./tour/BookingTour').catch(() => ({
    default: ({ close, embedded }: { close: () => void; embedded?: unknown }) =>
      embedded ? (
        <div className="stage-loading" role="alert">
          3D 공간을 불러오지 못했습니다. 레코와의 채팅이나 아래 달력으로 예약할 수 있습니다.
        </div>
      ) : (
        <div className="tour-loading" role="alert">
          투어를 불러오지 못했습니다. 선택한 일정은 유지됩니다.
          <button onClick={close}>예약 화면으로 돌아가기</button>
        </div>
      ),
  })),
)

// The guide is films of a person by default; `?guide=3d` brings back the rigged model to compare.
const guideLook =
  new URLSearchParams(location.search).get('guide') === '3d'
    ? guideModel
    : { idle: guideIdle, wave: guideWave, talk: guideTalk }

const titles = {
  guide: '공간 및 요금 안내',
  directions: '오시는 길',
  login: '간편 로그인',
  quote: '견적서 작성',
  sheet: '대관 견적서',
  mail: '이메일로 견적서 보내기',
  result: '결제 결과',
  my: '내 예약',
  admin: '운영 관리',
  account: '내 계정',
  terms: '운영 정책',
  privacy: '개인정보처리방침',
}
type Modal = keyof typeof titles | 'checkout' | ''
type AfterLogin = 'checkout' | 'my' | ''
const readCart = (): Picked[] => {
  try {
    const stored: Picked[] = JSON.parse(sessionStorage.getItem('cart') || '[]')
    return stored.filter(
      (s) => bookable.includes(s.room) && ['day', 'evening'].includes(s.period) && typeof s.day === 'string',
    )
  } catch {
    return []
  }
}
function App() {
  const [tour, setTour] = useState(location.hash === '#tour')
  const [v, setV] = useState<Snapshot>(),
    [day, setDay] = useState('')
  // until is the last day of a selected period. extend is set while one more date would complete a period.
  const [until, setUntil] = useState(''),
    [extend, setExtend] = useState(false)
  const [items, setItems] = useState<Picked[]>(readCart),
    [quote, setQuote] = useState<Quote>()
  const [modal, show] = useState<Modal>(''),
    [result, setResult] = useState<Order>()
  const [paymentNotice, setPaymentNotice] = useState('')
  const [alert, setAlert] = useState(''),
    [menu, setMenu] = useState(false)
  // The lobby guide's latest line, the chat's input and the embedded tour's controls.
  const [said, setSaid] = useState(invites[0])
  const chat = useRef<HTMLInputElement>(null)
  const remote = useRef<Remote | null>(null)
  // The first screen. Scrolling down it walks through the rooms, and the booking board follows.
  const track = useRef<HTMLElement>(null)
  const reply = useRef<((text: string, shown: string) => void) | null>(null)
  const [ride, setRide] = useState<Ride>({ playing: false, at: 'start' })
  const [bubbled, setBubbled] = useState(false)
  // Whether the room still fills most of the window.
  const [over, setOver] = useState(true)
  const loaded = !!v && !!day
  useEffect(() => {
    const look = () => {
      const el = track.current
      if (el) setOver(el.getBoundingClientRect().bottom > innerHeight * 0.4)
    }
    look()
    addEventListener('scroll', look, { passive: true })
    addEventListener('resize', look)
    return () => {
      removeEventListener('scroll', look)
      removeEventListener('resize', look)
    }
  }, [loaded])
  const close = () => show('')
  // The date pressed right after another one closes a period. Any other press starts over with one day.
  function pickDay(d: string) {
    const range = extend && d !== day
    setDay(range && d < day ? d : range ? day : d)
    setUntil(range ? (d < day ? day : d) : '')
    setExtend(!range)
  }
  function change(next: Picked[]) {
    setExtend(false)
    setItems(next)
    sessionStorage.setItem('cart', JSON.stringify(next))
    setQuote(undefined)
    sessionStorage.removeItem('quoteId')
    setAlert('')
  }
  async function snapshot() {
    const data = await api<Snapshot>('/snapshot')
    setV(data)
    return data
  }
  const refresh = () =>
    snapshot().catch(() => setAlert('일정 조회에 실패했습니다. 잠시 뒤 새로고침해 주세요.'))
  function completed(order: Order) {
    if (order.status === 'confirmed' || order.status === 'confirming') change([])
    setResult(order)
    show('result')
    refresh()
  }
  function resume() {
    const page = sessionStorage.getItem('afterLogin') as AfterLogin
    sessionStorage.removeItem('afterLogin')
    show(page === 'checkout' && items.length ? 'checkout' : page === 'my' ? 'my' : '')
  }
  function requireLogin(page: AfterLogin) {
    setMenu(false)
    if (v?.me) show(page || 'account')
    else {
      sessionStorage.setItem('afterLogin', page)
      show('login')
    }
  }
  async function logout() {
    try {
      if (!v?.demo) await api('/auth/sign-out', {})
      await api('/logout', {})
      change([])
      close()
      await snapshot()
    } catch (err) {
      close()
      setAlert(errorText(err))
    }
  }
  useEffect(() => {
    async function start() {
      const data = await snapshot()
      const today = kstDay(data.now)
      const span = Array.from({ length: 61 }, (_, i) => shift(today, i))
      const first =
        items.find((s) => span.includes(s.day))?.day ?? span.find((d) => hasTime(data, d)) ?? today
      setDay(first)
      const quoteId = sessionStorage.getItem('quoteId')
      const path = location.pathname,
        params = new URLSearchParams(location.search)
      const pendingId = sessionStorage.getItem('pendingOrder')
      let retry = ''
      if (path === '/payment/success') {
        show('result')
        if (!pendingId || pendingId !== params.get('orderId')) {
          history.replaceState({}, '', '/')
          setPaymentNotice('결제 요청을 시작한 창에서 내 예약을 확인해 주세요.')
          return
        }
        try {
          const order = await confirmPayment(
            pendingId,
            Number(params.get('amount')),
            params.get('paymentKey') || '',
          )
          sessionStorage.removeItem('pendingOrder')
          if (order.status === 'failed' && items.length && data.me) retry = paymentFailed
          else completed(order)
        } catch (err) {
          setPaymentNotice(errorText(err) + ' 다시 결제하기 전에 내 예약에서 결제 상태를 확인해 주세요.')
        }
        if (!retry) {
          history.replaceState({}, '', '/')
          return
        }
      }
      if (path !== '/') history.replaceState({}, '', '/')
      if (quoteId) {
        try {
          setQuote(await api<Quote>('/quotes/' + encodeURIComponent(quoteId)))
        } catch {
          sessionStorage.removeItem('quoteId')
          setAlert('견적서 조회 기한이 지나 일정을 복원했습니다.')
        }
      }
      if (path === '/resume' && data.me) resume()
      if (path === '/my') {
        if (data.me) show('my')
        else {
          sessionStorage.setItem('afterLogin', 'my')
          show('login')
        }
      }
      if (path === '/login-error') setAlert('로그인을 완료하지 못했습니다. 다시 시도해 주세요.')
      if (path === '/payment/fail') {
        const hold = params.get('hold')
        const id = params.get('orderId') || hold
        if (id && id === pendingId && (!hold || hold === id) && /^LC[a-f0-9]{21}$/.test(id)) {
          try {
            await abandonOrder(id)
            sessionStorage.removeItem('pendingOrder')
            if (items.length && data.me)
              retry = params.get('code') === 'PAY_PROCESS_CANCELED' ? paymentCancelled : paymentFailed
          } catch {
            // An in-flight or approved order cannot be abandoned.
          }
        }
      }
      if (retry && (await refresh())?.me) {
        setPaymentNotice(retry)
        show('checkout')
      } else if (path === '/payment/fail' || retry) {
        setPaymentNotice('다시 결제하기 전에 내 예약에서 주문 상태를 확인해 주세요.')
        show('result')
      }
    }
    start().catch((err) => setAlert(errorText(err)))
    const timer = setInterval(() => {
      if (!document.hidden) refresh()
    }, 45000)
    window.addEventListener('focus', refresh)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [])
  if (!v || !day)
    return alert ? (
      <div className="loading">
        <p>{alert}</p>
        <button className="outline" onClick={() => location.reload()}>
          다시 시도
        </button>
      </div>
    ) : (
      // The frame of the first screen, so the loading scene stays put while the page arrives.
      <>
        <header className="over">
          <div className="wrap navBar">
            <a className="brand" href="/">
              <img src="/mark.svg" alt="" />
              렛츠코딩라운지
            </a>
          </div>
        </header>
        <main>
          <section className="journey">
            <div className="stage">
              <Loader step={0} />
            </div>
          </section>
        </main>
      </>
    )
  const lines = items
    .map((s) => ({ ...s, ...price(s) }))
    .sort((a, b) => starts(a) - starts(b) || a.room.localeCompare(b.room))
  const stale = items.some((item) => unavailable(item, v.now, v.taken))
  const guide = () => {
    setMenu(false)
    show('guide')
  }
  function exitTour(target?: string) {
    setTour(false)
    if (location.hash === '#tour') history.replaceState(null, '', location.pathname + location.search)
    refresh()
    if (target)
      requestAnimationFrame(() => {
        const el = document.getElementById(target)
        el?.focus({ preventScroll: true })
        el?.scrollIntoView({ block: 'center' })
      })
  }
  const book = () => {
    setPaymentNotice('')
    requireLogin('checkout')
  }
  const historyView = () => requireLogin('my')
  // At once: gliding there would rush the visitor through every room on the way.
  const reveal = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'instant' })
  function act(effect: Effect) {
    if (modal) return
    if (effect.type === 'add') {
      change([...items, ...effect.slots])
      // The board below follows the day the guide just booked.
      setDay(effect.slots[0].day)
      setUntil('')
    } else if (effect.type === 'clear') change([])
    else if (effect.type === 'go') remote.current?.go(effect.place)
    else if (effect.type === 'autotour') remote.current?.play()
    else if (effect.screen === 'calendar') reveal('reserve')
    else if (effect.screen === 'courses') reveal('courses')
    else if (effect.screen === 'checkout') book()
    else if (effect.screen === 'my') historyView()
    else show(effect.screen === 'quote' && quote ? 'sheet' : effect.screen)
  }
  function showTour() {
    reveal('tour')
  }
  return (
    <>
      <header className={over && !menu ? 'over' : ''}>
        <div className="wrap navBar">
          <a className="brand" href="/">
            <img src="/mark.svg" alt="" />
            렛츠코딩라운지
          </a>
          <nav className={menu ? 'expanded' : ''}>
            <a className="active" href="#reserve" onClick={() => setMenu(false)}>
              실습실 예약
            </a>
            <button onClick={guide}>공간·요금 안내</button>
            <a href="#courses" onClick={() => setMenu(false)}>
              AI 강의
            </a>
            <button onClick={historyView}>내 예약</button>
            {v.me?.admin && (
              <button
                onClick={() => {
                  show('admin')
                  setMenu(false)
                }}
              >
                운영 관리
              </button>
            )}
            {v.me?.admin && (
              <button
                onClick={() => {
                  setTour(true)
                  setMenu(false)
                }}
              >
                3D 투어 관리
              </button>
            )}
          </nav>
          <button className="login" onClick={() => requireLogin('')}>
            <UserRound size={17} />
            {v.me ? '내 계정' : '로그인'}
          </button>
          <button className="hamburger" onClick={() => setMenu(!menu)} aria-label="메뉴" aria-expanded={menu}>
            <Menu />
          </button>
        </div>
      </header>
      <main>
        <section className="journey" id="tour" ref={track}>
          <div className="stage">
            <h1 className="unseen">AI 실습실 대관 예약</h1>
            {tour ? (
              <div className="stage-loading">3D 공간 투어를 크게 보고 있습니다.</div>
            ) : (
              <Suspense fallback={<Loader step={1} />}>
                <BookingTour
                  admin={false}
                  close={() => {}}
                  reserve={() => {}}
                  embedded={{
                    say: said,
                    model: guideLook,
                    talk: () => chat.current?.focus({ preventScroll: true }),
                    accept: isInvite(said)
                      ? { label: tourChip.label, run: () => reply.current?.(tourChip.send, tourChip.label) }
                      : undefined,
                    track,
                    onRide: setRide,
                    onBubble: setBubbled,
                    remote,
                  }}
                />
              </Suspense>
            )}
            <Concierge
              v={v}
              items={items}
              act={act}
              book={book}
              onSay={setSaid}
              input={chat}
              ride={ride}
              present={over && !modal && !tour}
              bubbled={bubbled}
              reply={reply}
              stop={() => remote.current?.stop()}
            />
            {ride.at === 'start' && !ride.playing && (
              <span className="scrollCue" aria-hidden="true">
                스크롤하며 둘러보기
                <ChevronDown size={18} />
              </span>
            )}
          </div>
        </section>
        <div className="wrap">
          {alert && (
            <div className="banner row" role="alert">
              {alert}
              <button onClick={() => setAlert('')}>닫기</button>
            </div>
          )}
          <div className="board" id="reserve" tabIndex={-1}>
            <Calendar v={v} day={day} until={until} onDay={pickDay} items={items} />
            <Slots v={v} day={day} until={until} items={items} change={change} />
            <Summary
              stale={stale}
              lines={lines}
              remove={(l) => change(items.filter((s) => slotKey(s) !== slotKey(l)))}
              reset={() => change([])}
              quote={() => show(quote ? 'sheet' : 'quote')}
              book={book}
            />
          </div>
          <section className="tips">
            <h3>
              <Info size={18} />
              예약 안내
            </h3>
            <ul>
              <li>나잇(00:00 – 08:00)은 현재 운영하지 않습니다.</li>
              <li>실습실 한 곳을 통째로 빌리는 요금이며 인원에 따라 달라지지 않습니다.</li>
              <li>여러 날짜와 구간을 함께 예약할 수 있습니다. 연속 이용 시 추가 할인은 없습니다.</li>
            </ul>
            <button className="outline" onClick={guide}>
              <Monitor size={17} />
              PC 사양 및 요금표
              <ChevronRight size={15} />
            </button>
          </section>
          <Courses tour={showTour} />
        </div>
      </main>
      <Footer demo={v.demo} open={show} />
      {tour && !modal && (
        <Suspense
          fallback={
            <div className="tour-loading" role="status">
              301호를 불러오는 중…
              <button onClick={() => exitTour()}>닫기</button>
            </div>
          }
        >
          <BookingTour
            admin={!!v.me?.admin}
            close={() => exitTour()}
            reserve={(room) => exitTour(room ? 'room-' + room : 'reserve')}
          />
        </Suspense>
      )}
      {modal === 'checkout' ? (
        <CheckoutDialog
          lines={lines}
          quote={quote}
          v={v}
          stale={stale}
          notice={paymentNotice}
          close={close}
          complete={completed}
          refresh={refresh}
        />
      ) : (
        modal && (
          <Dialog
            key={modal}
            title={titles[modal]}
            close={modal === 'result' && !result && !paymentNotice ? undefined : close}
          >
            {modal === 'guide' && <Guide close={close} />}
            {modal === 'directions' && <Directions />}
            {modal === 'terms' && <Terms />}
            {modal === 'privacy' && <Privacy />}
            {modal === 'login' && (
              <Login
                v={v}
                done={async () => {
                  await snapshot()
                  resume()
                }}
              />
            )}
            {modal === 'account' && (
              <>
                <h3>
                  <CircleUserRound size={20} /> {v.me?.name}님
                </h3>
                <button className="outline full" onClick={historyView}>
                  <CalendarCheck2 size={18} />내 예약
                </button>
                {v.me?.admin && (
                  <button className="outline full" onClick={() => show('admin')}>
                    <Settings size={18} />
                    운영 관리
                  </button>
                )}
                <button className="textButton" onClick={logout}>
                  <LogOut size={15} />
                  로그아웃
                </button>
              </>
            )}
            {modal === 'quote' && (
              <CompanyForm
                lines={lines}
                quote={quote}
                done={(q) => {
                  setQuote(q)
                  sessionStorage.setItem('quoteId', q.id)
                  show('sheet')
                }}
              />
            )}
            {modal === 'sheet' && quote && (
              <QuoteSheet q={quote} book={book} email={() => show('mail')} edit={() => show('quote')} />
            )}
            {modal === 'mail' && quote && <MailForm q={quote} v={v} back={() => show('sheet')} />}
            {modal === 'result' &&
              !result &&
              (paymentNotice ? (
                <>
                  <p className="error" role="alert">
                    {paymentNotice}
                  </p>
                  <button className="primary full" onClick={historyView}>
                    내 예약 보기
                  </button>
                </>
              ) : (
                <p role="status">결제 승인 결과를 확인하고 있습니다.</p>
              ))}
            {modal === 'result' && result && (
              <div className="success">
                {result.status === 'confirmed' && <CheckCircle2 />}
                <h3>
                  {v.demo ? '테스트 · ' : ''}
                  {statuses[result.status]}
                </h3>
                <p>
                  {result.id} · {won(result.amount)}
                </p>
                <DetailRows lines={result.lines} />
                {result.status === 'confirming' && (
                  <p>재결제하지 마시고 내 예약에서 처리 결과를 확인해 주세요.</p>
                )}
                {result.status === 'confirmed' && result.receipt && (
                  <a className="textButton" href={result.receipt} target="_blank" rel="noreferrer">
                    결제 영수증
                  </a>
                )}
                <button className="primary full" onClick={historyView}>
                  내 예약 보기
                </button>
              </div>
            )}
            {(modal === 'my' || modal === 'admin') && (
              <History v={v} day={day} admin={modal === 'admin'} refresh={refresh} />
            )}
          </Dialog>
        )
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
