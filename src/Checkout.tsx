import { useState } from 'react'
import { flushSync } from 'react-dom'
import { CreditCard, Landmark, LoaderCircle } from 'lucide-react'
import { abandonOrder, api, confirmPayment, errorText, type Hold } from './api'
import { Dialog } from './Dialogs'
import { CheckoutForm, DetailRows } from './Forms'
import {
  proofs,
  won,
  type Checkout,
  type Line,
  type Order,
  type Proof,
  type Quote,
  type Snapshot,
} from './lib/booking'
import { pay, paymentCancelled } from './payment'

interface Props {
  lines: Line[]
  quote?: Quote
  v: Snapshot
  stale: boolean
  notice: string
  complete: (order: Order) => void
  close: () => void
  refresh: () => Promise<unknown>
}

export default function CheckoutDialog({ lines, quote, v, stale, notice, complete, close, refresh }: Props) {
  const [held, setHeld] = useState<Hold & { proof: Proof }>()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(notice)
  const [correction, setCorrection] = useState('')
  const demo = v.demo && held
  const external = !!held && !v.demo
  // A refresh while the provider has focus includes this very order in the occupied slots.
  const unavailable = stale && !busy && !held

  async function release(id: string, reason: string) {
    setBusy(true)
    setCorrection('')
    try {
      await abandonOrder(id)
      if (sessionStorage.getItem('pendingOrder') === id) sessionStorage.removeItem('pendingOrder')
    } catch {
      reason = '결제 대기 해제를 확인하지 못했습니다. 내 예약에서 주문 상태를 확인해 주세요.'
    } finally {
      await refresh()
      setMessage(reason)
      setHeld(undefined)
      setBusy(false)
    }
  }

  async function reserve(body: Checkout) {
    if (busy || held || stale || (!v.demo && !v.paymentKey)) return
    setBusy(true)
    setMessage('')
    let order: Hold
    try {
      order = await api<Hold>('/orders', body)
    } catch (err) {
      await refresh()
      setBusy(false)
      throw err
    }
    if (v.demo) {
      setHeld({ ...order, proof: body.proof })
      setBusy(false)
      return
    }
    try {
      sessionStorage.setItem('pendingOrder', order.id)
      // Release the browser's modal focus trap before the SDK mounts its own window.
      flushSync(() => setHeld({ ...order, proof: body.proof }))
      await pay(v.paymentKey!, order, body.proof, setCorrection)
      // Toss redirects to /payment/success or /payment/fail. Only the server can confirm.
    } catch (err) {
      const cancelled =
        err &&
        typeof err === 'object' &&
        'code' in err &&
        ['USER_CANCEL', 'PAY_PROCESS_CANCELED'].includes(String(err.code))
      await release(order.id, cancelled ? paymentCancelled : errorText(err))
    }
  }

  async function approveDemo(order: Hold) {
    setBusy(true)
    try {
      complete(await confirmPayment(order.id, order.amount, 'demo-' + order.id))
    } catch (err) {
      setMessage(errorText(err))
      setBusy(false)
    }
  }

  const dismiss = demo ? () => release(demo.id, paymentCancelled) : close
  const backToPayment = () => setCorrection('')
  return (
    <>
      {external && (
        <div className="paymentWait" role="status">
          <LoaderCircle size={24} />
          토스페이먼츠에서 결제를 진행해 주세요.
        </div>
      )}
      <Dialog
        title={correction ? '결제수단 확인' : demo ? '테스트 결제' : '예약 및 결제'}
        close={correction ? backToPayment : busy ? undefined : dismiss}
        suspended={external && !correction}
      >
        {correction && (
          <>
            <p role="alert">{correction}</p>
            <button className="primary full" onClick={backToPayment}>
              결제창으로 돌아가기
            </button>
          </>
        )}
        <div hidden={!!held}>
          <CheckoutForm
            lines={lines}
            quote={quote}
            v={v}
            reserve={reserve}
            disabled={unavailable || busy || !!held}
            message={
              unavailable ? '현재 이용할 수 없는 일정이 있습니다. 다시 선택해 주세요.' : held ? '' : message
            }
          />
        </div>
        {demo && (
          <>
            <div className="bill row">
              <b>결제 금액</b>
              <strong>{won(demo.amount)}</strong>
            </div>
            <DetailRows lines={lines} />
            <p className="row">
              {demo.proof === 'card' ? <CreditCard /> : <Landmark />}
              {demo.proof === 'card' ? '신용·체크카드' : '계좌이체'} · {proofs[demo.proof]}
            </p>
            <p className="demoNote">실제 청구 없이 결제와 예약 확정을 테스트합니다.</p>
            {message && (
              <p className="error" role="alert">
                {message}
              </p>
            )}
            <button className="primary full" autoFocus disabled={busy} onClick={() => approveDemo(demo)}>
              {busy ? '처리 중…' : won(demo.amount) + ' 테스트 결제'}
            </button>
            <button className="textButton" disabled={busy} onClick={dismiss}>
              결제 취소
            </button>
          </>
        )}
      </Dialog>
    </>
  )
}
