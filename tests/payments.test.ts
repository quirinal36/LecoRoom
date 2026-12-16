import assert from 'node:assert/strict'
import test from 'node:test'
import type { Env } from '../worker/env'
import { tossKey, tossMode } from '../worker/payments'

const env = (TOSS_CLIENT_KEY?: string, TOSS_SECRET_KEY?: string) =>
  ({ TOSS_CLIENT_KEY, TOSS_SECRET_KEY }) as Env

test('Toss keys are accepted only as a matching pair', () => {
  assert.equal(tossMode(env('test_ck_a', 'test_sk_b')), 'test')
  assert.equal(tossMode(env('live_ck_a', 'live_sk_b')), 'live')
  assert.equal(tossMode(env('test_gck_a', 'test_gsk_b')), 'test')
  assert.equal(tossMode(env('live_gck_a', 'live_gsk_b')), 'live')
  assert.equal(tossKey(env('live_gck_a', 'live_gsk_b')), 'live_gck_a')
  for (const [client, secret] of [
    ['live_gck_a', 'live_sk_b'],
    ['live_ck_a', 'live_gsk_b'],
    ['test_gck_a', 'live_gsk_b'],
    ['live_gsk_a', 'live_gsk_b'],
    ['live_gck_a', undefined],
    [undefined, 'live_gsk_b'],
  ])
    assert.equal(tossKey(env(client, secret)), null)
})
