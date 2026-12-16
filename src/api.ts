import type { Order, Proof } from './lib/booking'

export async function api<T>(path: string, data?: unknown): Promise<T> {
  const res = await fetch(
    '/api' + path,
    data === undefined
      ? { cache: 'no-store' }
      : {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        },
  )
  const body = (await res.json()) as { error?: string; message?: string }
  if (!res.ok)
    throw new Error(typeof body.error === 'string' ? body.error : body.message || '서버 요청에 실패했습니다.')
  return body as T
}
// The AI guide's answer, or null when it is unavailable and the rule-based guide should answer.
export type GuideAnswer = { say: string | null; command: string | null }
let guideOff = false
export async function askGuide(question: unknown): Promise<GuideAnswer | null> {
  if (guideOff) return null
  try {
    const res = await fetch('/api/concierge', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(question),
      signal: AbortSignal.timeout(30000),
    })
    if (res.ok) return (await res.json()) as GuideAnswer
    // Not set up on this server: stop asking for the rest of the visit.
    if (res.headers.get('x-guide') === 'off') guideOff = true
  } catch {
    // Offline or too slow.
  }
  return null
}
export const errorText = (err: unknown) => (err instanceof Error ? err.message : '다시 시도해 주세요.')
export type Hold = { id: string; amount: number; expires: number }
export async function pay(key: string, order: Hold, proof: Proof) {
  const { loadTossPayments, ANONYMOUS } = await import('@tosspayments/tosspayments-sdk')
  const sdk = await loadTossPayments(key)
  const payment = sdk.payment({ customerKey: ANONYMOUS })
  const base = {
    orderId: order.id,
    orderName: '렛츠코딩라운지 AI 실습실 대관',
    amount: { currency: 'KRW' as const, value: order.amount },
    successUrl: location.origin + '/payment/success',
    failUrl: location.origin + '/payment/fail',
  }
  if (proof === 'card') await payment.requestPayment({ ...base, method: 'CARD' })
  else
    await payment.requestPayment({
      ...base,
      method: 'TRANSFER',
      transfer: {
        cashReceipt: { type: proof === 'invoice' ? '미발행' : proof === 'expense' ? '지출증빙' : '소득공제' },
      },
    })
}
export function confirmPayment(orderId: string, amount: number, paymentKey: string) {
  return api<Order>('/payments/confirm', { orderId, amount, paymentKey })
}
