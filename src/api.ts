import type { Order } from './lib/booking'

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
export function abandonOrder(id: string) {
  return api('/orders/' + encodeURIComponent(id) + '/abandon', {})
}
export async function confirmPayment(orderId: string, amount: number, paymentKey: string) {
  const confirm = () => api<Order>('/payments/confirm', { orderId, amount, paymentKey })
  const order = await confirm()
  if (order.status !== 'confirming') return order
  // The server only looks up the original paymentKey for an order already being confirmed.
  await new Promise((resolve) => setTimeout(resolve, 2000))
  return confirm().catch(() => order)
}
