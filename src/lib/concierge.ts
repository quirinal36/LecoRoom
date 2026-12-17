// The lobby guide's side of the booking chat. It reads a visitor's message, answers from the
// same price and availability rules as the booking board, and says what the page should do.
import {
  across,
  between,
  bookable,
  capacity,
  closed,
  dateLabel,
  inRange,
  kstDay,
  periods,
  plan,
  price,
  shift,
  slotKey,
  totals,
  unavailable,
  weekday,
  weekend,
  won,
  type Period,
  type Picked,
  type Slot,
} from './booking'
import { company, siteName, venue } from './company'
import { courseById, courseInfo } from './courses'

export const guideName = '레코'
export type Place = '로비' | '유리방' | '방 1' | '방 3' | '방 2'
export type Screen = 'checkout' | 'quote' | 'guide' | 'directions' | 'my' | 'calendar' | 'courses'
export type Effect =
  | { type: 'add'; slots: Slot[] }
  | { type: 'clear' }
  | { type: 'open'; screen: Screen }
  | { type: 'go'; place: Place }
  | { type: 'autotour' }
// What a chip sends is read like a typed message, so chips and typing share one path.
export type Chip = { label: string; send: string }
// Remember an explicit reservation request while collecting a date and time, in either order.
// tour marks that the guide has just asked whether to walk through the rooms.
export type Memo = { days: string[]; periods: Period[]; checkout?: boolean; tour?: boolean }
// missed marks the answer given when the message was not understood.
export type Turn = { say: string[]; chips: Chip[]; effects: Effect[]; memo: Memo; missed?: true }
export type Context = { now: number; taken: string[]; items: Picked[]; memo: Memo }
export const blank: Memo = { days: [], periods: [] }

const room = bookable[0]
const names = ['일', '월', '화', '수', '목', '금', '토']
const pattern =
  /(\d{4})-(\d{2})-(\d{2})|(\d{1,2})\s*월\s*(\d{1,2})\s*일?|(\d{1,2})\s*[/.]\s*(\d{1,2})(?![\d:])|(\d{1,2})\s*일(?!\s*(?:요|간|동안))|(오늘|내일|모레|글피)|(이번|다음|다다음)?\s*주?\s*(주말)|(이번|다음|다다음)?\s*주?\s*([월화수목금토일])요일/g

// Dates named in a message, in the order they were written. Two dates joined by
// "부터", "까지" or "~" stand for every day between them.
export function parseDays(text: string, now: number) {
  const today = kstDay(now)
  const year = Number(today.slice(0, 4))
  const iso = (y: number, m: number, d: number) =>
    [y, String(m).padStart(2, '0'), String(d).padStart(2, '0')].join('-')
  const monday = shift(today, -((weekday(today) + 6) % 7))
  const weeks = { 이번: 0, 다음: 1, 다다음: 2 }
  const found: string[] = []
  let invalid = false
  // A bare "22일" after "12월 20일" belongs to the same month.
  let latest = today
  const joined = text.replace(/(\d{1,2})\s*[~\-–]\s*(\d{1,2})\s*일/g, '$1일~$2일')
  for (const m of joined.matchAll(pattern)) {
    const days: string[] = []
    if (m[1]) days.push(m[0])
    else if (m[4] || m[6]) {
      const month = Number(m[4] ?? m[6]),
        date = Number(m[5] ?? m[7])
      const day = iso(year, month, date)
      days.push(day < today ? iso(year + 1, month, date) : day)
    } else if (m[8]) {
      const [y, month] = latest.split('-').map(Number)
      const day = iso(y, month, Number(m[8]))
      days.push(day < latest ? iso(month === 12 ? y + 1 : y, (month % 12) + 1, Number(m[8])) : day)
    } else if (m[9]) days.push(shift(today, ['오늘', '내일', '모레', '글피'].indexOf(m[9])))
    else if (m[11]) {
      const saturday = shift(monday, 5 + 7 * weeks[(m[10] as keyof typeof weeks) ?? '이번'])
      // On a Sunday "주말" without a week still means today.
      days.push(...[saturday, shift(saturday, 1)].filter((d) => m[10] || d >= today))
      if (!days.length) days.push(shift(saturday, 7), shift(saturday, 8))
    } else if (m[13]) {
      const offset = (names.indexOf(m[13]) + 6) % 7
      const week = m[12] as keyof typeof weeks | undefined
      const day = shift(monday, offset + 7 * weeks[week ?? '이번'])
      days.push(!week && day < today ? shift(day, 7) : day)
    }
    for (const day of days) {
      if (!real(day)) invalid = true
      else {
        found.push(day)
        latest = day
      }
    }
  }
  const span =
    found.length === 2 &&
    found[0] < found[1] &&
    /부터|까지|~|–|—|-/.test(joined.replace(/\d{4}-\d{2}-\d{2}/g, '@'))
  const all = [...new Set(span ? between(found[0], found[1]).slice(0, 61) : found)].sort()
  const days = all.filter((d) => inRange(d, now))
  return { days, invalid, outside: all.length > days.length }
}

export function parsePeriods(text: string): Period[] {
  const words: Record<Period, RegExp> = {
    night: /나잇|나이트|새벽|심야/,
    day: /데이|주간|낮|오전|오후|종일/,
    evening: /이브닝|저녁|야간|밤/,
  }
  return periods.filter((p) => words[p].test(text))
}

// Korean particles depend on whether the word ends in a consonant.
const closedEnd = (word: string) => (word.charCodeAt(word.length - 1) - 0xac00) % 28 > 0
const topic = (word: string) => word + (closedEnd(word) ? '은' : '는')
const is = (word: string) => word + (closedEnd(word) ? '이에요.' : '예요.')
const real = (day: string) => {
  const time = Date.parse(day + 'T00:00:00Z')
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === day
}
const slotName = (s: Picked) =>
  dateLabel(s.day) +
  ' ' +
  s.room +
  '실 ' +
  plan[s.period].name +
  (s.courseId ? ' + ' + courseById(s.courseId)?.title : '')
const sum = (slots: Slot[]) => won(totals(slots.map(price)).total)
const spanLabel = (days: string[]) =>
  days.length > 1 ? dateLabel(days[0]) + ' – ' + dateLabel(days[days.length - 1]) : dateLabel(days[0])
// The next days that still have a period to book.
export function openDays(now: number, taken: string[], count = 4) {
  const today = kstDay(now)
  const free = (day: string) => periods.some((period) => !unavailable({ day, room, period }, now, taken))
  return Array.from({ length: 61 }, (_, i) => shift(today, i))
    .filter(free)
    .slice(0, count)
}
// A message the guide understands, about a day that can really be booked.
export function sample(now: number, taken: string[]) {
  const [, month, date] = (openDays(now, taken, 1)[0] ?? kstDay(now)).split('-').map(Number)
  return month + '월 ' + date + '일 이브닝'
}
const dayChips = (c: Context): Chip[] => [
  ...openDays(c.now, c.taken).map((day) => ({ label: dateLabel(day), send: day })),
  { label: '달력에서 고르기', send: '달력 보기' },
]
const cartChips: Chip[] = [
  { label: '예약·결제', send: '예약 진행' },
  { label: '견적서 받기', send: '견적서' },
  { label: '날짜 추가', send: '다른 날짜 추가' },
  { label: '선택 비우기', send: '선택 비우기' },
]
export const tourChip: Chip = { label: '네, 둘러볼래요', send: '자동 투어 시작' }
const menu: Chip[] = [
  { label: '공간 둘러보기', send: tourChip.send },
  { label: '예약하기', send: '예약하고 싶어요' },
  { label: '요금 안내', send: '요금 알려줘' },
  { label: '오시는 길', send: '위치 알려줘' },
]
// The question the guide keeps coming back to, in the lobby and where a walk was left off.
export const invites = [
  '공간을 둘러보시겠어요?',
  '제가 안내해 드릴게요. 공간을 둘러보시겠어요?',
  'A실과 B실도 보여 드릴게요. 공간을 둘러보시겠어요?',
]
export const resumeInvite = '이어서 공간을 둘러보시겠어요?'
export const inviteChips: Chip[] = [tourChip, ...menu.slice(1)]
// Said where the walk ends, just above the booking board.
export const closing = {
  say: '301호를 모두 둘러보셨어요! 아래로 내려가면 바로 예약할 수 있어요.',
  chips: [
    { label: '예약하러 가기', send: '달력 보기' },
    { label: 'AI 강의 보기', send: '강의 소개' },
    { label: '다시 둘러보기', send: tourChip.send },
  ],
}
// What to offer after an answer that asks for nothing in particular.
export const idleChips = (items: Picked[]) => (items.length ? cartChips : menu)
export const cartLine = (items: Picked[]) =>
  '선택 ' + items.length + '건, 합계 ' + sum(items) + '(부가세 포함)이에요.'

export function greet(c: Omit<Context, 'memo'>): Turn {
  const say = ['안녕하세요! ' + siteName + ' 안내를 맡은 ' + guideName + '예요.']
  if (c.items.length)
    return {
      say: [...say, '담아 두신 일정이 있네요. ' + cartLine(c.items) + ' 이어서 진행할까요?'],
      chips: cartChips,
      effects: [],
      memo: blank,
    }
  return {
    say: [
      ...say,
      '이용할 날짜를 말씀해 주시면 여기서 바로 예약을 도와드릴게요. 예: “' + sample(c.now, c.taken) + '”',
      invites[0],
    ],
    chips: inviteChips,
    effects: [],
    memo: { ...blank, tour: true },
  }
}

// Days with a period still to choose: one chip for each period that can be booked.
function offer(days: string[], c: Context, lead: string[] = [], checkout = false): Turn {
  const chips: Chip[] = []
  const shut: string[] = []
  for (const period of periods) {
    const { mine, free } = across(days, room, period, c.items, c.now, c.taken)
    const { name, hours } = plan[period]
    if (free.length)
      chips.push({
        label: name + ' ' + hours + ' · ' + (days.length > 1 ? free.length + '일 ' : '') + sum(free),
        send: name,
      })
    else if (mine.length) shut.push(topic(name) + ' 이미 담겨 있어요.')
    else if (!closed.includes(period) && days.length === 1)
      shut.push(topic(name) + ' ' + is(unavailable({ day: days[0], room, period }, c.now, c.taken)))
  }
  if (!chips.length)
    return {
      say: [
        ...lead,
        spanLabel(days) + '에는 새로 예약할 수 있는 구간이 없어요. 다른 날짜는 어떠세요?',
        ...shut,
      ],
      chips: dayChips(c),
      effects: [],
      memo: blank,
    }
  const discount = days.some(weekend) ? ' 토·일요일은 10% 할인된 금액이에요.' : ''
  return {
    say: [
      ...lead,
      spanLabel(days) + ' ' + room + '실에서 고를 수 있는 구간이에요. 부가세 포함 금액입니다.' + discount,
      ...shut,
    ],
    chips: [...chips, { label: '다른 날짜', send: '다른 날짜 추가' }],
    effects: [],
    memo: { days, periods: [], checkout },
  }
}

const checkoutGuide = '예약 정보와 금액을 확인해 주세요. 결제를 마치면 예약이 확정돼요.'
function openCheckout(): Turn {
  return {
    say: [checkoutGuide],
    chips: cartChips,
    effects: [{ type: 'open', screen: 'checkout' }],
    memo: blank,
  }
}
function add(days: string[], wanted: Period[], c: Context, lead: string[], checkout: boolean): Turn {
  const keys = new Set(c.items.map(slotKey))
  const fresh: Slot[] = [],
    said = [...lead]
  for (const period of wanted)
    for (const day of days) {
      const slot = { day, room, period }
      const reason = unavailable(slot, c.now, c.taken)
      if (keys.has(slotKey(slot)) && !reason) {
        if (!checkout) said.push(topic(slotName(slot)) + ' 이미 담겨 있어요.')
      } else if (reason)
        said.push(
          closed.includes(period)
            ? topic(plan[period].name) + ' 현재 운영하지 않아요.'
            : topic(slotName(slot)) + ' ' + reason + (closedEnd(reason) ? '이라' : '라') + ' 담지 못했어요.',
        )
      else fresh.push(slot)
    }
  const notes = [...new Set(said)].slice(0, 4)
  if (!fresh.length) {
    if (checkout && !notes.length && c.items.length) return openCheckout()
    const rest = offer(days, c, notes)
    return rest.memo.days.length ? rest : { ...rest, chips: c.items.length ? cartChips : rest.chips }
  }
  const items = [...c.items, ...fresh]
  const listed =
    fresh.length > 3
      ? spanLabel(fresh.map((s) => s.day).sort()) + ' 사이 ' + fresh.length + '건'
      : fresh.map((s) => slotName(s) + '(' + plan[s.period].hours + ')').join(', ')
  // A partial match needs the visitor's review before proceeding.
  const proceed = checkout && !notes.length
  const effects: Effect[] = [{ type: 'add', slots: fresh }]
  if (proceed) effects.push({ type: 'open', screen: 'checkout' })
  return {
    say: [
      ...notes,
      listed + ' 담았어요. ' + cartLine(items),
      proceed ? checkoutGuide : '바로 예약을 진행할까요, 날짜를 더 고를까요?',
    ],
    chips: cartChips,
    effects,
    memo: blank,
  }
}

const places: [RegExp, Place, string][] = [
  [/a\s*실|에이\s*실|실습실/i, '방 3', 'A실로 안내할게요. 최대 ' + capacity.A + '명, 1인 1PC 실습실이에요.'],
  [/b\s*실|비\s*실/i, '방 2', 'B실로 안내할게요. B실은 지금 예약을 받지 않고 둘러보기만 할 수 있어요.'],
  [/유리방|회의실|미팅룸/, '유리방', '유리방으로 안내할게요.'],
  [/로비|안내\s*데스크|입구/, '로비', '로비로 돌아올게요. 저는 여기 있어요!'],
]

// Questions whose answers are the facts the AI guide is given, so both guides say the same.
export const topics = ['요금 알려줘', '운영 시간', 'PC 사양', '정원', '주차', '편의 서비스', '환불', '문의']

const amenities: [RegExp, string][] = [
  [/정수기|냉온수|냉수|온수|찬물|뜨거운\s*물|마실\s*물/, '정수기에서 냉수와 온수를 이용할 수 있어요.'],
  [/와이\s*파이|wi[\s-]?fi|무선\s*인터넷/, '와이파이를 이용할 수 있어요.'],
  [/다과|음료|간식|마실\s*거/, '예약하신 분들께는 다과와 음료를 제공해 드려요.'],
  [
    /복합기|팩스|fax|프린[트터]|출력|인쇄|복사기/,
    '필요하시면 복합기로 문서를 출력하거나 팩스를 보낼 수 있어요.',
  ],
]

function asksRestroomCode(text: string) {
  const compact = text.replace(/\s/g, '')
  return /화장실[의은는에]?(?:출입)?(?:문|도어락)?(?:잠금)?(?:비밀번호|비번|암호|번호|코드)|(?:restroom|toilet|bathroom)(?:door|access)?(?:password|passcode|code|pin)/i.test(
    compact,
  )
}

function asksComputerCode(text: string) {
  const compact = text.replace(/\s/g, '').toLowerCase()
  const device =
    /(?:컴퓨터|컴터|피씨|피시|pc|윈도우|windows|computer)[의은는를에]?(?:첫)?(?:화면)?[에은는]?(?:어떻게)?/
  const request =
    /^(?:로그인|잠금|비밀번호|비번|암호|핀번호|pin|password|login|unlock|열때|열려면|열어|여는|켜면|켰|켜는|켤때|켜고|켜요|켜나요|(?:뭐|뭘|무엇을)입력)/
  return compact
    .split(device)
    .slice(1)
    .some((part) => request.test(part))
}

export function asksAccessCode(text: string) {
  return asksRestroomCode(text) || asksComputerCode(text)
}

function amenityAnswers(text: string) {
  if (/견적서|영수증/.test(text)) return []
  const all = /편의|부대\s*시설|제공\s*서비스|예약\s*혜택/.test(text)
  const answers = amenities.filter(([pattern]) => all || pattern.test(text)).map(([, answer]) => answer)
  if (asksRestroomCode(text)) answers.push('화장실 비밀번호는 0201이에요.')
  if (asksComputerCode(text)) answers.push('컴퓨터 로그인 화면에 0538을 입력하시면 돼요.')
  return answers
}

// A message that is nothing but a yes or a no. Anything more is read for what it asks.
const whole = (words: string) => new RegExp('^(?:(?:' + words + ')(?:[\\s,.!~^ㅎㅋ]+|$))+$')
const agree = whole(
  [
    '(?:네|넵|넹|예|응|웅|엉|어){1,3}',
    '그래요?|그래\\s*줘요?|그럼요?|그럴게요?|그럴래요?|그러죠|그러자|좋아요?|좋습니다|좋지요?|좋죠',
    'ㅇㅇ|ㅇㅋ|ㄱㄱ|고고|오케이|콜|물론(?:이죠|이지|이에요|입니다)?|당연(?:하죠|하지요?|히)',
    '부탁(?:해요?|드려요|드립니다|할게요)|시작(?:해요?|해\\s*줘요?|해\\s*주세요|하자|할게요?)?',
    '가자|가요|갈래요?|볼래요?|볼게요?|보고\\s*싶어요?|할래요?|할게요?|해\\s*줘요?|해\\s*주세요',
    '(?:안내해|보여)\\s*(?:줘요?|주세요)|yes|yeah|yep|yup|y|okay|ok|sure|please|of course',
  ].join('|'),
)
const decline = whole(
  [
    '아니(?:요|야|에요|오)?|아뇨|괜찮(?:아요?|습니다)|됐(?:어요?|습니다)|싫(?:어요?|습니다)',
    '(?:나중|다음)에(?:요|\\s*[할볼갈]게요?)?|안\\s*(?:볼래|할래|갈래|봐|해)요?|no|nope|thanks|not now',
  ].join('|'),
)
export function answerOf(input: string): 'yes' | 'no' | undefined {
  const text = input.trim().toLowerCase()
  return agree.test(text) ? 'yes' : decline.test(text) ? 'no' : undefined
}

export function respond(input: string, asked: Context): Turn {
  const text = input.trim().toLowerCase()
  // The question about the tour stands only until the next message.
  const { tour: invited, ...memo } = asked.memo
  const c: Context = { ...asked, memo }
  const turn = (say: string[], chips: Chip[] = menu, effects: Effect[] = [], memo = c.memo): Turn => ({
    say,
    chips,
    effects,
    memo,
  })
  const askDay = (lead: string, checkout = false) =>
    turn([lead], dayChips(c), [], { days: [], periods: c.memo.periods, checkout })
  if (!text) return turn(['말씀해 주시면 도와드릴게요.'])
  const tour = () =>
    turn(['좋아요, 제가 안내할게요! 화면을 스크롤하면 언제든 직접 둘러볼 수 있어요.'], menu, [
      { type: 'autotour' },
    ])
  const answer = invited && answerOf(text)
  if (answer === 'yes') return tour()
  if (answer === 'no') return turn(['네, 편하게 보세요. 화면을 스크롤하면 언제든 둘러볼 수 있어요.'])
  if (/처음으로|초기화|다시 시작/.test(text)) return greet(c)
  if (/달력|캘린더/.test(text))
    return turn(['아래 예약 달력으로 안내할게요. 달력에서 고른 일정도 저와 함께 이어갈 수 있어요.'], menu, [
      { type: 'open', screen: 'calendar' },
    ])
  if (/내\s*예약|예약\s*(내역|확인|조회|취소|변경)|환불/.test(text))
    return turn(
      [
        '내 예약 화면을 열어 드릴게요. 로그인이 필요해요.',
        '결제한 예약은 이용일 하루 전까지 취소를 신청하면 100% 환불되고, 이용일 당일에는 취소할 수 없어요.',
      ],
      menu,
      [{ type: 'open', screen: 'my' }],
    )
  if (/비우|비워|전부\s*(삭제|지워|취소)|다\s*(지워|삭제)|전체\s*삭제/.test(text))
    return c.items.length
      ? turn(
          ['선택한 일정을 모두 비웠어요. 새로 고르실 날짜를 알려주세요.'],
          dayChips(c),
          [{ type: 'clear' }],
          blank,
        )
      : turn(['지금은 담긴 일정이 없어요.'])
  if (/다른\s*날|날짜\s*(추가|변경|더)|더\s*(고를|담|추가)/.test(text))
    return askDay('추가할 날짜를 알려주세요. “20일부터 22일까지”처럼 기간으로 말씀하셔도 돼요.')

  const directions = /위치|주소|오시는|찾아가|가는\s*길|지도|길찾기/.test(text)
  const locationAnswer = () =>
    turn(
      ['렛츠코딩라운지 주소는 ' + venue.address + '예요.', venue.parking],
      menu,
      directions ? [{ type: 'open', screen: 'directions' }] : [],
    )
  if (/주차|출차/.test(text)) return directions ? locationAnswer() : turn([venue.parking])
  if (/강의|강사|수업|교육/.test(text) && /얼마|요금|비용|강의료|가격|인당|시간|할인/.test(text))
    return turn(
      [courseInfo],
      [
        { label: '강의 소개', send: '강의 소개' },
        { label: '일정 선택', send: '달력 보기' },
      ],
    )
  const services = amenityAnswers(text)
  if (services.length) return turn(services, idleChips(c.items))
  const { days, invalid, outside } = parseDays(text, c.now)
  const wanted = parsePeriods(text)
  const asking = /얼마|요금|가격|비용|가능|비어|있나|되나|\?/.test(text)
  const requested =
    /이대로|결제창|(?:예약|결제)\s*(진행|확정|완료|할게|할래|해\s*줘|해\s*주세요|하기|하고\s*싶|부탁|이요|$)/.test(
      text,
    )
  const checkout =
    !asking &&
    !invalid &&
    !outside &&
    !/견적|취소|말고|담아|나중에/.test(text) &&
    (requested || (!!c.memo.checkout && !!(days.length || wanted.length)))
  const lead = /b\s*실|비\s*실/i.test(text) ? ['B실은 지금 예약을 받지 않아 A실로 안내할게요.'] : []
  if (days.length) {
    const periodsFor = wanted.length ? wanted : c.memo.periods
    return periodsFor.length && !asking
      ? add(days, periodsFor, c, lead, checkout)
      : offer(days, c, lead, checkout && !lead.length)
  }
  if (invalid) return askDay('달력에 없는 날짜예요. 다시 한 번 알려주시겠어요?')
  if (outside)
    return askDay(
      '예약은 오늘부터 ' +
        dateLabel(shift(kstDay(c.now), 60)) +
        '까지만 받을 수 있어요. 그 안에서 골라 주세요.',
    )
  if (wanted.length && !asking) {
    if (c.memo.days.length) return add(c.memo.days, wanted, c, lead, checkout)
    if (wanted.every((p) => closed.includes(p)))
      return turn([topic(plan[wanted[0]].name) + ' 현재 운영하지 않아요. 데이나 이브닝은 어떠세요?'])
    return turn(
      [wanted.map((p) => plan[p].name).join(', ') + ' 구간이군요. 이용할 날짜를 알려주세요.'],
      dayChips(c),
      [],
      { days: [], periods: wanted, checkout: checkout && !lead.length },
    )
  }
  if (/견적/.test(text))
    return c.items.length
      ? turn(['견적서 작성 창을 열었어요. 로그인 없이 받아 보실 수 있어요.'], cartChips, [
          { type: 'open', screen: 'quote' },
        ])
      : askDay('견적서는 일정을 고른 뒤에 만들 수 있어요. 이용할 날짜를 알려주세요.')
  if (checkout)
    return c.items.length
      ? openCheckout()
      : askDay('먼저 이용할 날짜를 알려주세요. 날짜와 시간대를 고르면 예약 및 결제 창이 열려요.', true)
  if (/담은|담긴|선택한|장바구니|내역/.test(text))
    return c.items.length
      ? turn(
          [
            c.items
              .slice(0, 6)
              .map((s) => slotName(s) + ' ' + won(price(s).total))
              .join('\n') + (c.items.length > 6 ? '\n외 ' + (c.items.length - 6) + '건' : ''),
            cartLine(c.items),
          ],
          cartChips,
        )
      : askDay('아직 담긴 일정이 없어요. 이용할 날짜를 알려주세요.')
  if (/요금|가격|얼마|비용|대관료|할인/.test(text)) {
    const cost = (period: Period, day: string) => won(price({ day, room, period }).total)
    // A Friday and a Saturday stand for the weekday and weekend prices.
    const rows = periods
      .filter((p) => !closed.includes(p))
      .map(
        (p) =>
          plan[p].name +
          '(' +
          plan[p].hours +
          ') 평일 ' +
          cost(p, '2026-12-18') +
          ', 주말 ' +
          cost(p, '2026-12-19'),
      )
    return turn(
      [
        room + '실 대관료예요.\n' + rows.join('\n'),
        '부가세 포함이고 토·일요일은 10% 할인돼요. 실습실을 통째로 빌리는 요금이라 인원에 따라 달라지지 않아요.',
      ],
      [
        { label: '요금표 보기', send: '요금표 열어줘' },
        { label: '예약하기', send: '예약하고 싶어요' },
      ],
      /요금표|표/.test(text) ? [{ type: 'open', screen: 'guide' }] : [],
    )
  }
  if (/투어|구경|둘러|보여|안내해|가\s*줘|가\s*보|이동/.test(text) || /^[ab]\s*실$/.test(text)) {
    const place = places.find(([words]) => words.test(text))
    if (place) return turn([place[2]], menu, [{ type: 'go', place: place[1] }])
    if (/투어|구경|둘러/.test(text) && !/안\s*(?:할|볼|해|둘러|구경)|않|말고|싫|나중/.test(text))
      return tour()
  }
  if (directions || /어디/.test(text)) return locationAnswer()
  if (/사양|스펙|pc|컴퓨터|장비|모니터|프로그램|소프트웨어/.test(text))
    return turn(
      [
        'A실은 1인 1PC이고 사양은 AMD 3400급 · RAM 16GB · SSD 512GB예요.',
        '영상 편집, AI 음악 생성, Blender 3D, Unity와 Roblox 게임 제작 실습을 할 수 있어요. 장비는 대관료에 포함돼요.',
      ],
      [
        { label: 'A실 둘러보기', send: 'A실 보여줘' },
        { label: '예약하기', send: '예약하고 싶어요' },
      ],
    )
  if (/인원|몇\s*명|정원|수용/.test(text))
    return turn(['A실은 최대 ' + capacity.A + '명까지 이용할 수 있어요. 인원이 달라져도 대관료는 같아요.'])
  if (/운영|몇\s*시|언제까지|시간/.test(text))
    return turn([
      periods
        .map((p) => plan[p].name + ' ' + plan[p].hours + (closed.includes(p) ? ' (현재 미운영)' : ''))
        .join('\n'),
      '오늘부터 60일 뒤까지 예약할 수 있어요.',
    ])
  if (/강의|강사|수업|교육/.test(text))
    return turn([courseInfo, '아래 강의 소개에서 과정을 확인해 보세요.'], menu, [
      { type: 'open', screen: 'courses' },
    ])
  if (/전화|문의|연락|상담|직원|사람/.test(text))
    return turn(['전화 ' + company.phone + ', 이메일 ' + company.email + '로 문의해 주세요.'])
  if (/예약|대관|빌리|이용/.test(text))
    return askDay('좋아요! 언제 이용하실 건가요? 날짜를 누르거나 직접 말씀해 주세요.')
  if (/안녕|반가|하이|hello|\bhi\b/.test(text))
    return turn(['안녕하세요! 예약이나 공간에 대해 편하게 물어보세요.'])
  if (/고마|감사|땡큐/.test(text))
    return turn(['천만에요. 더 필요한 게 있으면 말씀해 주세요.'], c.items.length ? cartChips : menu)
  return {
    ...turn([
      '제가 잘 이해하지 못했어요. “' +
        sample(c.now, c.taken) +
        '”처럼 날짜와 구간을 말씀하시거나 아래 버튼을 눌러 주세요.',
      '직접 상담은 ' + company.phone + '으로 연락해 주세요.',
    ]),
    missed: true,
  }
}
