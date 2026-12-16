import type { TossPaymentsWidgets } from '@tosspayments/tosspayments-sdk'
import type { Hold } from './api'
import type { Proof } from './lib/booking'

export const usesWidgets = (key: string) => /^(test|live)_gck_/.test(key)
export const paymentCancelled = '결제를 취소했습니다. 선택한 일정으로 다시 결제할 수 있습니다.'
export const paymentFailed = '결제를 완료하지 못했습니다. 결제수단을 확인하고 다시 시도해 주세요.'
const expired = '결제 시간이 지났습니다. 일정을 다시 확인해 주세요.'

function paymentRequest(id: string, proof: Proof) {
  return {
    orderId: id,
    orderName: '렛츠코딩라운지 AI 실습실 대관 · ' + (proof === 'card' ? '카드' : '계좌이체'),
    successUrl: location.origin + '/payment/success',
    // A cancellation may come back without an orderId. Bind that redirect to this hold.
    failUrl: location.origin + '/payment/fail?hold=' + encodeURIComponent(id),
  }
}

type Correction = (message: string) => void

async function openWidget(widgets: TossPaymentsWidgets, order: Hold, proof: Proof, correct: Correction) {
  const request = paymentRequest(order.id, proof)
  await widgets.setAmount({ currency: 'KRW', value: order.amount })
  const checkout = await widgets.renderPaymentWindow({ orderName: request.orderName })
  // Rendering is only the start. Wait for a payment or a dismissal before unlocking the form.
  await new Promise<void>((resolve, reject) => {
    let requested = false
    const timer = window.setTimeout(
      async () => {
        requested = true
        await checkout.destroy().catch(() => {})
        reject(new Error(expired))
      },
      Math.max(0, order.expires - Date.now()),
    )
    checkout.on('cancel', async () => {
      clearTimeout(timer)
      requested = true
      reject(new Error(paymentCancelled))
    })
    checkout.on('paymentRequest', async ({ paymentMethod }) => {
      if (requested) return
      // Toss can default to a different method. Let the customer switch in this same window.
      if (paymentMethod.method !== (proof === 'card' ? 'CARD' : 'TRANSFER')) {
        correct(
          proof === 'card'
            ? '카드 매출전표를 받으려면 결제창에서 카드를 선택해 주세요.'
            : '선택한 증빙을 받으려면 결제창에서 계좌이체를 선택해 주세요.',
        )
        return
      }
      requested = true
      clearTimeout(timer)
      try {
        if (Date.now() >= order.expires) throw new Error(expired)
        await widgets.requestPayment(request)
        resolve()
      } catch (err) {
        await checkout.destroy().catch(() => {})
        reject(err)
      }
    })
  })
}

export async function pay(key: string, order: Hold, proof: Proof, correct: Correction) {
  const { loadTossPayments, ANONYMOUS } = await import('@tosspayments/tosspayments-sdk')
  const sdk = await loadTossPayments(key)
  if (Date.now() >= order.expires) throw new Error(expired)
  const customer = { customerKey: ANONYMOUS }
  if (usesWidgets(key)) return openWidget(sdk.widgets(customer), order, proof, correct)

  const payment = sdk.payment(customer)
  const base = {
    ...paymentRequest(order.id, proof),
    amount: { currency: 'KRW' as const, value: order.amount },
  }
  if (proof === 'card') return payment.requestPayment({ ...base, method: 'CARD' })
  return payment.requestPayment({
    ...base,
    method: 'TRANSFER',
    transfer: {
      cashReceipt: { type: proof === 'invoice' ? '미발행' : proof === 'expense' ? '지출증빙' : '소득공제' },
    },
  })
}
