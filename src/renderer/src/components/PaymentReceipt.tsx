import { createPortal } from 'react-dom'
import type { JSX } from 'react'
import { ReceiptHead, type ShopInfo } from './ReceiptHead'
import { formatMoney } from '../lib/money'
import { paperStyle } from '../lib/receipt'

export interface PaymentReceiptData {
  customer: string
  phone?: string | null
  /** What the debt was for — items off the original bill, or the note. */
  what?: string | null
  /** The whole debt, before anything was paid. */
  total: number
  /** Received before today. */
  paidBefore: number
  /** Received now. */
  amount: number
  /** Still owed after this payment. */
  remaining: number
  /** For a plan: the next instalment still outstanding. */
  nextDue?: { date: string; amount: number } | null
  at: Date
  takenBy: string
}

/**
 * The slip a customer gets when they pay something off a debt.
 *
 * A part payment is the moment most likely to be disputed later — "I gave you
 * two hundred" — so the slip states all four numbers plainly: what the debt
 * was, what had been paid, what came in today, and what is left.
 */
export function PaymentReceipt({
  data,
  shop,
  inline = false
}: {
  data: PaymentReceiptData
  shop: ShopInfo
  inline?: boolean
}): JSX.Element {
  const body = (
    <div
      className={inline ? 'receipt' : 'print-area receipt'}
      style={paperStyle()}
      aria-hidden={inline ? undefined : true}
    >
      <ReceiptHead shop={shop} />
      <div className="rc-center rc-strong" style={{ marginTop: '1mm' }}>PAYMENT RECEIVED</div>

      <div className="rc-rule" />
      <div className="rc-kv"><span>Customer</span><span className="rc-strong">{data.customer}</span></div>
      {data.phone ? <div className="rc-kv"><span>Phone</span><span>{data.phone}</span></div> : null}
      <div className="rc-kv">
        <span>Date</span>
        <span>{data.at.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</span>
      </div>
      {data.what ? <div className="rc-sm" style={{ marginTop: '1mm' }}>For: {data.what}</div> : null}

      <div className="rc-rule" />
      <div className="rc-kv"><span>Total debt</span><span className="rc-num">{formatMoney(data.total, false)}</span></div>
      <div className="rc-kv"><span>Paid earlier</span><span className="rc-num">{formatMoney(data.paidBefore, false)}</span></div>

      {/* The two figures the customer came for. */}
      <div className="rc-total"><span>PAID NOW</span><span>{formatMoney(data.amount)}</span></div>
      <div className="rc-total" style={{ borderTop: 'none', marginTop: 0 }}>
        <span>REMAINING</span>
        <span>{formatMoney(data.remaining)}</span>
      </div>

      {data.remaining > 0 && data.nextDue ? (
        <>
          <div className="rc-rule" />
          <div className="rc-kv">
            <span>Next instalment</span>
            <span className="rc-num">{formatMoney(data.nextDue.amount, false)}</span>
          </div>
          <div className="rc-kv">
            <span>Due on</span>
            <span className="rc-strong">
              {new Date(data.nextDue.date).toLocaleDateString('en-IN', { dateStyle: 'medium' })}
            </span>
          </div>
        </>
      ) : null}

      {data.remaining === 0 ? (
        <>
          <div className="rc-rule" />
          <div className="rc-center rc-strong">FULLY PAID — NOTHING OWED</div>
        </>
      ) : null}

      <div className="rc-rule" />
      <div className="rc-center rc-sm rc-foot">
        <div>Received by {data.takenBy}</div>
        <div style={{ marginTop: '4mm' }}>Customer ____________ Shop ____________</div>
      </div>
    </div>
  )

  return inline ? body : createPortal(body, document.body)
}
