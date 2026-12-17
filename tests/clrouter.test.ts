import assert from 'node:assert/strict'
import test from 'node:test'
import { baseUrl, chat, models, retryAfter, RouterError } from '../worker/clrouter'
import { answer, instructions, question } from '../worker/concierge'
import { blank, respond, topics } from '../src/lib/concierge'

const now = Date.parse('2026-12-16T10:00:00+09:00')
const ok = {
  model: 'openai/gpt-6.1-sol',
  choices: [{ message: { role: 'assistant', content: '안녕하세요' }, finish_reason: 'stop' }],
  usage: { prompt_tokens: 14, completion_tokens: 72, total_tokens: 86 },
  plexus: { request_id: 'r1', executed_model: 'gpt-sol', cost_won: 2, budget_remaining_won: 3732709 },
}
const failure = (code: string, type = 'server_error') => ({
  error: { message: 'x', type, code },
  plexus: { request_id: 'e1', cost_won: 0, budget_remaining_won: 100 },
})
// A server that gives the listed answers in turn and notes what it was sent.
function server(...answers: [number, unknown, Record<string, string>?][]) {
  const calls: { url: string; init: RequestInit }[] = [],
    waits: number[] = []
  const fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url, init })
    const [status, body, headers] = answers[calls.length - 1]
    return new Response(JSON.stringify(body), { status, headers })
  }) as typeof globalThis.fetch
  return { calls, waits, options: { fetch, sleep: async (ms: number) => void waits.push(ms) } }
}
const request = { messages: [{ role: 'user' as const, content: '안녕' }] }

test('a chat is sent with the bearer key and the default model, and the cost comes back', async () => {
  const s = server([200, ok])
  const result = await chat('plx_test', request, s.options)
  assert.equal(s.calls[0].url, baseUrl + '/chat/completions')
  assert.equal((s.calls[0].init.headers as Record<string, string>).Authorization, 'Bearer plx_test')
  assert.equal(JSON.parse(s.calls[0].init.body as string).model, 'plexus/gpt-sol')
  assert.equal(result.content, '안녕하세요')
  assert.deepEqual(
    [result.plexus.executed_model, result.plexus.cost_won, result.plexus.budget_remaining_won],
    ['gpt-sol', 2, 3732709],
  )
})
test('429 waits for Retry-After and tries again', async () => {
  const s = server([429, failure('rate_limited', 'rate_limit_error'), { 'Retry-After': '3' }], [200, ok])
  assert.equal((await chat('k', request, s.options)).content, '안녕하세요')
  assert.deepEqual(s.waits, [3000])
  assert.equal(retryAfter('Wed, 16 Dec 2026 01:00:05 GMT', now), 5000)
  assert.equal(retryAfter(null, now), null)
})
test('a Retry-After longer than the visitor would wait gives up at once', async () => {
  const s = server([429, failure('rate_limited'), { 'Retry-After': '120' }], [200, ok])
  await assert.rejects(chat('k', request, s.options), (e: RouterError) => e.status === 429)
  assert.equal(s.calls.length, 1)
})
test('502 and 503 are retried, then reported with the request id', async () => {
  const bad: [number, unknown] = [502, failure('upstream_error')]
  const recovered = server(bad, [200, ok])
  await chat('k', request, recovered.options)
  assert.deepEqual(recovered.waits, [500])
  const down = server(bad, [503, failure('upstream_unavailable')], bad)
  await assert.rejects(
    chat('k', request, down.options),
    (e: RouterError) => e.code === 'upstream_error' && e.plexus.request_id === 'e1',
  )
  assert.equal(down.calls.length, 3)
})
test('an empty budget and a wrong request are final', async () => {
  for (const [status, code] of [
    [402, 'budget_exceeded'],
    [404, 'model_not_found'],
    [400, 'prompt_injection_blocked'],
  ] as const) {
    const s = server([status, failure(code)], [200, ok])
    await assert.rejects(chat('k', request, s.options), (e: RouterError) => e.code === code)
    assert.equal(s.calls.length, 1)
  }
})
test('the model list is read with GET', async () => {
  const s = server([200, { object: 'list', data: [{ id: 'plexus/gpt-sol', tier: 't3' }] }])
  assert.deepEqual(await models('k', s.options), [{ id: 'plexus/gpt-sol', tier: 't3' }])
  assert.equal(s.calls[0].init.method, 'GET')
})
test('the AI guide is told the facts the rule-based guide gives', () => {
  const c = { now, taken: [], items: [], memo: blank }
  for (const topic of topics) assert.equal(respond(topic, c).missed, undefined, topic)
  const text = instructions({ ...c, items: [{ day: '2026-12-20', room: 'A', period: 'day' }] })
  assert.match(text, /데이\(09:00 – 18:00\) 평일 660,000원, 주말 594,000원/)
  assert.match(text, /오늘은 2026-12-16 수요일/)
  assert.match(text, /선택 1건, 합계 594,000원/)
  assert.match(text, /100% 환불/)
  assert.match(text, /정수기.*냉수.*온수/)
  assert.match(text, /와이파이/)
  assert.match(text, /예약하신 분들께.*다과와 음료/)
  assert.match(text, /복합기.*출력.*팩스/)
  assert.doesNotMatch(text, /0201|0538/)
})
test('every command the AI guide is taught is one the rule-based guide understands', () => {
  const items = [{ day: '2026-12-20', room: 'A' as const, period: 'day' as const }]
  const c = { now, taken: [], items, memo: blank }
  const quoted = [
    ...instructions(c)
      .split('# desk 명령')[1]
      .split('# 안내 정보')[0]
      .matchAll(/“([^”]+)”/g),
  ]
  assert.ok(quoted.length > 15)
  for (const [, command] of quoted) assert.equal(respond(command, c).missed, undefined, command)
  assert.equal(respond('12월 21일부터 23일까지 데이', c).effects[0].type, 'add')
  assert.deepEqual(respond('이번 주말 가능?', c).effects, [])
})
test('an answer is a command, words, or both; a question is checked', () => {
  const call = (command: unknown) => ({ name: 'desk', arguments: JSON.stringify({ command }) })
  assert.deepEqual(answer('', call(' 내일 이브닝 ')), { say: null, command: '내일 이브닝' })
  assert.deepEqual(answer('네!', { name: 'desk', arguments: '{' }), { say: '네!', command: null })
  assert.throws(() => answer(' ', call(7)))
  const base = { message: '안녕', history: [], items: [], memo: blank }
  assert.ok(question.safeParse(base).success)
  assert.ok(!question.safeParse({ ...base, message: 'x'.repeat(301) }).success)
  assert.ok(!question.safeParse({ ...base, key: 'plx_' }).success)
})
