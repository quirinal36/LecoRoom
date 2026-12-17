import assert from 'node:assert/strict'
import test from 'node:test'
import {
  answerOf,
  blank,
  greet,
  openDays,
  parseDays,
  parsePeriods,
  respond,
  type Context,
} from '../src/lib/concierge'

// Wednesday 16 December 2026, 10:00 in Korea.
const now = Date.parse('2026-12-16T10:00:00+09:00')
const ctx = (over: Partial<Context> = {}): Context => ({ now, taken: [], items: [], memo: blank, ...over })
const days = (text: string) => parseDays(text, now).days

test('dates are read from the ways visitors write them', () => {
  assert.deepEqual(days('12월 20일 이브닝'), ['2026-12-20'])
  assert.deepEqual(days('12/24'), ['2026-12-24'])
  assert.deepEqual(days('2027-01-05'), ['2027-01-05'])
  assert.deepEqual(days('오늘이랑 모레'), ['2026-12-16', '2026-12-18'])
  assert.deepEqual(days('20일'), ['2026-12-20'])
  assert.deepEqual(days('5일에 갈게요'), ['2027-01-05'])
  assert.deepEqual(days('1월 3일'), ['2027-01-03'])
  assert.deepEqual(days('토요일'), ['2026-12-19'])
  assert.deepEqual(days('월요일'), ['2026-12-21'])
  assert.deepEqual(days('다음 주 수요일'), ['2026-12-23'])
  assert.deepEqual(days('이번 주말'), ['2026-12-19', '2026-12-20'])
  assert.deepEqual(days('3일 동안 쓰고 싶어요'), [])
})
test('two dates joined as a period cover every day between them', () => {
  assert.deepEqual(days('12월 20일부터 22일까지'), ['2026-12-20', '2026-12-21', '2026-12-22'])
  assert.deepEqual(days('20~22일'), ['2026-12-20', '2026-12-21', '2026-12-22'])
  assert.deepEqual(days('12/30 ~ 1/2'), ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'])
  assert.deepEqual(days('20일, 22일'), ['2026-12-20', '2026-12-22'])
})
test('impossible and distant dates are reported, not guessed', () => {
  assert.deepEqual(parseDays('13월 40일', now), { days: [], invalid: true, outside: false })
  assert.deepEqual(parseDays('2월 30일', now), { days: [], invalid: true, outside: false })
  assert.deepEqual(parseDays('5월 1일', now), { days: [], invalid: false, outside: true })
  assert.match(respond('5월 1일', ctx()).say[0], /2월 14일/)
})
test('periods are read by name and by time of day', () => {
  assert.deepEqual(parsePeriods('저녁에요'), ['evening'])
  assert.deepEqual(parsePeriods('데이랑 이브닝 둘 다'), ['day', 'evening'])
  assert.deepEqual(parsePeriods('새벽'), ['night'])
  assert.deepEqual(parsePeriods('날짜 추가'), [])
})
test('a date offers its open periods and the chosen one goes into the cart', () => {
  const offer = respond('12월 20일', ctx())
  assert.deepEqual(offer.effects, [])
  assert.deepEqual(offer.memo.days, ['2026-12-20'])
  assert.deepEqual(
    offer.chips.map((c) => c.send),
    ['데이', '이브닝', '다른 날짜 추가'],
  )
  assert.match(offer.chips[1].label, /297,000원/)
  const added = respond('이브닝', ctx({ memo: offer.memo }))
  assert.deepEqual(added.effects, [
    { type: 'add', slots: [{ day: '2026-12-20', room: 'A', period: 'evening' }] },
  ])
  assert.match(added.say.join(' '), /선택 1건, 합계 297,000원/)
  assert.deepEqual(added.memo, blank)
})
test('a date with a period is added at once, a question is only answered', () => {
  const direct = respond('12월 21일부터 22일까지 데이로 예약할게요', ctx())
  assert.equal(direct.effects[0].type === 'add' && direct.effects[0].slots.length, 2)
  assert.deepEqual(direct.effects[1], { type: 'open', screen: 'checkout' })
  assert.match(direct.say.join(' '), /합계 1,320,000원/)
  assert.deepEqual(respond('토요일 저녁 얼마예요?', ctx()).effects, [])
  const later = respond('이브닝', ctx())
  assert.deepEqual(later.memo.periods, ['evening'])
  assert.equal(respond('내일', ctx({ memo: later.memo })).effects[0].type, 'add')
})
test('explicit booking opens checkout after adding the entire selection, never for a partial match', () => {
  const day = '2026-12-17'
  const add = { type: 'add', slots: [{ day, room: 'A', period: 'evening' }] }
  const checkout = { type: 'open', screen: 'checkout' }
  assert.deepEqual(respond('내일 이브닝 예약해 줘', ctx()).effects, [add, checkout])
  const memo = respond('내일', ctx()).memo
  assert.deepEqual(respond('저녁으로 결제할게요', ctx({ memo })).effects, [add, checkout])
  assert.deepEqual(respond('내일 이브닝', ctx()).effects, [add])
  assert.deepEqual(respond('내일 이브닝 예약 가능해요?', ctx()).effects, [])
  const partial = respond('내일 데이랑 이브닝 예약 진행', ctx({ taken: [day + '/A/day'] }))
  assert.deepEqual(partial.effects, [add])
})
test('예약하기 continues through date and time selection, and checks out an already selected slot once', () => {
  const slot = { day: '2026-12-17', room: 'A' as const, period: 'evening' as const }
  const checkout = { type: 'open', screen: 'checkout' }
  const start = respond(greet(ctx()).chips.find((c) => c.label === '예약하기')!.send, ctx())
  const date = respond('내일', ctx({ memo: start.memo }))
  const time = respond(date.chips[1].send, ctx({ memo: date.memo }))
  assert.deepEqual(time.effects, [{ type: 'add', slots: [slot] }, checkout])
  assert.deepEqual(time.memo, blank)
  const first = respond('저녁 예약할게요', ctx())
  assert.deepEqual(respond('내일', ctx({ memo: first.memo })).effects, time.effects)
  assert.deepEqual(respond('내일 이브닝 예약', ctx({ items: [slot] })).effects, [checkout])
  assert.deepEqual(respond('결제창 열어줘', ctx({ items: [slot] })).effects, [checkout])
  for (const message of ['내일 이브닝 가능해요?', '내일 이브닝만 담아 줘', '내일 이브닝 견적']) {
    const reply = respond(message, ctx({ memo: start.memo }))
    assert.ok(!reply.effects.some((e) => e.type === 'open' && e.screen === 'checkout'))
  }
})
test('taken, closed and duplicate periods are refused with the reason', () => {
  const taken = ['2026-12-20/A/evening']
  const full = respond('12월 20일 이브닝', ctx({ taken }))
  assert.deepEqual(full.effects, [])
  assert.match(full.say.join(' '), /이브닝은 예약 불가라 담지 못했어요/)
  assert.deepEqual(full.chips[0].send, '데이')
  assert.match(respond('12월 20일 나잇', ctx()).say.join(' '), /나잇은 현재 운영하지 않아요/)
  const items = [{ day: '2026-12-20', room: 'A' as const, period: 'day' as const }]
  const again = respond('12월 20일 데이', ctx({ items }))
  assert.deepEqual(again.effects, [])
  assert.match(again.say.join(' '), /이미 담겨 있어요/)
  // Today's day period has already begun.
  assert.match(respond('오늘 데이', ctx()).say.join(' '), /마감이라 담지 못했어요/)
  assert.ok(!openDays(now, taken.concat('2026-12-20/A/day')).includes('2026-12-20'))
})
test('checkout and quote open only with something in the cart', () => {
  const items = [{ day: '2026-12-20', room: 'A' as const, period: 'day' as const }]
  assert.deepEqual(respond('예약 진행', ctx()).effects, [])
  assert.deepEqual(respond('예약 진행', ctx({ items })).effects, [{ type: 'open', screen: 'checkout' }])
  assert.deepEqual(respond('견적서', ctx({ items })).effects, [{ type: 'open', screen: 'quote' }])
  assert.deepEqual(respond('선택 비우기', ctx({ items })).effects, [{ type: 'clear' }])
  assert.match(greet(ctx({ items })).say[1], /선택 1건, 합계 594,000원/)
  assert.match(greet(ctx()).say[1], /예: “12월 16일 이브닝”/)
})
test('a yes to the offered tour starts it, and only right after the offer', () => {
  const { memo, say } = greet(ctx())
  assert.match(say.at(-1)!, /둘러보시겠어요\?/)
  const yes = [
    'yes',
    'Yes!',
    '그래',
    '네',
    '넵!',
    '네 좋아요',
    '응 그래',
    '좋아',
    'ㅇㅇ',
    'OK',
    '네, 부탁해요',
    '보여 주세요',
  ]
  for (const message of [...yes, '네 둘러볼래요'])
    assert.deepEqual(respond(message, ctx({ memo })).effects, [{ type: 'autotour' }], message)
  for (const message of ['아니요', '괜찮아요', '나중에 할게요', 'no', '안 둘러볼래요', '투어 안 할래'])
    assert.deepEqual(respond(message, ctx({ memo })).effects, [], message)
  // A yes with a question or a date in it is answered for what it asks.
  assert.match(respond('네 그런데 요금이 얼마예요?', ctx({ memo })).say[0], /대관료/)
  assert.equal(respond('응 내일 이브닝', ctx({ memo })).effects[0].type, 'add')
  // Once something else has been said, a bare yes is no longer about the tour.
  const later = respond('요금 알려줘', ctx({ memo })).memo
  assert.deepEqual(later, blank)
  assert.deepEqual(respond('네', ctx({ memo: later })).effects, [])
  // Long repetition must not stall the page.
  const began = performance.now()
  answerOf('네 '.repeat(59) + '?x')
  answerOf('시작해줘'.repeat(30))
  assert.ok(performance.now() - began < 50)
})
test('only explicit restroom code requests receive the code, including its leading zero', () => {
  for (const message of ['화장실 비밀번호 알려줘', '화장실 비번이 뭐예요?', '화장실 문 잠금번호']) {
    assert.match(respond(message, ctx()).say.join(' '), /화장실 비밀번호는 0201/)
  }
  for (const message of ['편의 서비스', '화장실 어디예요?', '와이파이 비밀번호', '화장실과 와이파이 비번']) {
    assert.doesNotMatch(respond(message, ctx()).say.join(' '), /0201/)
  }
})
test('computer login help keeps the leading zero and stays separate from other codes', () => {
  for (const message of [
    '컴퓨터 열 때 뭐 입력해요?',
    'PC 비번',
    '컴퓨터 화면에 뭘 입력하나요?',
    '윈도우 잠금 해제',
  ]) {
    const answer = respond(message, ctx())
    assert.match(answer.say.join(' '), /컴퓨터 로그인 화면에 0538을 입력/)
    assert.doesNotMatch(answer.say.join(' '), /0201/)
    assert.deepEqual(answer.effects, [])
  }
  for (const message of ['PC 사양', '편의 서비스', '화장실 비번', '컴퓨터에서 와이파이 비밀번호가 뭐예요?']) {
    assert.doesNotMatch(respond(message, ctx()).say.join(' '), /0538/)
  }
})
test('amenities can be requested together or individually without starting a booking', () => {
  const overview = respond('편의 서비스가 뭐가 있나요?', ctx()).say.join(' ')
  for (const [message, pattern] of [
    ['냉온수 정수기 있어요?', /정수기.*냉수.*온수/],
    ['Wi-Fi 되나요?', /와이파이/],
    ['예약하면 간식도 주나요?', /예약하신 분들께.*다과와 음료/],
    ['FAX 가능한가요?', /복합기.*출력.*팩스/],
  ] as const) {
    const answer = respond(message, ctx())
    assert.match(overview, pattern)
    assert.match(answer.say.join(' '), pattern)
    assert.deepEqual(answer.effects, [])
  }
  assert.match(respond('와이파이랑 출력 되나요?', ctx()).say.join(' '), /와이파이.*출력/)
})
test('parking fees and directions explain how to leave free of charge', () => {
  for (const message of ['주차 요금 얼마예요?', '무료 출차 가능한가요?', '오시는 길', '위치와 주차 비용']) {
    const answer = respond(message, ctx()).say.join(' ')
    assert.match(answer, /지하 1층과 지하 2층.*유료/)
    assert.match(answer, /학원에서 주차 등록.*무료로 출차/)
  }
})
test('questions about the space are answered and the tour follows along', () => {
  assert.match(respond('요금 알려줘', ctx()).say[0], /데이\(09:00 – 18:00\) 평일 660,000원, 주말 594,000원/)
  assert.deepEqual(respond('A실 보여줘', ctx()).effects, [{ type: 'go', place: '방 3' }])
  assert.deepEqual(respond('한 바퀴 둘러볼래요', ctx()).effects, [{ type: 'autotour' }])
  assert.deepEqual(respond('예약 취소하고 싶어요', ctx()).effects, [{ type: 'open', screen: 'my' }])
  for (const message of ['주소가 어디예요', '위치 알려줘', '오시는 길', '지도 보여줘']) {
    const answer = respond(message, ctx())
    assert.match(answer.say[0], /전북특별자치도 완주군 이서면 출판로 46-5, 대온빌딩 301호/)
    assert.deepEqual(answer.effects, [{ type: 'open', screen: 'directions' }])
  }
  assert.match(respond('ㅁㄴㅇㄹ', ctx()).say[0], /이해하지 못했어요/)
  for (const chip of greet(ctx()).chips)
    assert.doesNotMatch(respond(chip.send, ctx()).say[0], /이해하지 못했어요/)
})
