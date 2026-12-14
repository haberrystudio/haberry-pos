import { createPortal } from 'react-dom'
import type { JSX } from 'react'
import { ReceiptHead, type ShopInfo } from './ReceiptHead'
import { formatMoney } from '../lib/money'
import { paperStyle } from '../lib/receipt'

export interface ScheduleData {
  customer: string
  phone?: string | null
  items: string | null
  note: string | null
  price: number
  advance: number
  financed: number
  interest: number
  total: number
  monthly: number
  months: number
  dues: { seq: number; due_date: string; amount: number; paid_amount: number; status: string }[]
}

/**
 * The slip a qist customer takes home. It is not a receipt — it is the promise,
 * written down: every date, every amount, and what is still owed after each
 * one. A schedule the customer cannot see is a schedule they will dispute.
 */
export function SchedulePrint({
  data,
  shop,
  inline = false
}: {
  data: ScheduleData
  shop: ShopInfo
  /** Rendered in place for a preview, rather than into the print portal. */
  inline?: boolean
}): JSX.Element {
  // What is genuinely still owed: the plan total less everything received,
  // including part payments.
  const outstanding =
    data.total - data.dues.reduce((sum, d) => sum + (d.status === 'paid' ? d.amount : d.paid_amount), 0)
  // A separate counter walks down the rows for the "left after" column, so it
  // cannot eat the figure printed at the bottom.
  let running = outstanding
  const body = (
    <div
      className={inline ? 'receipt' : 'print-area receipt'}
      style={paperStyle()}
      aria-hidden={inline ? undefined : true}
    >
      <ReceiptHead shop={shop} />
      <div className="rc-center rc-strong" style={{ marginTop: '1mm' }}>INSTALMENT PLAN</div>

      <div className="rc-rule" />
      <div className="rc-kv"><span>Customer</span><span className="rc-strong">{data.customer}</span></div>
      {data.phone ? <div className="rc-kv"><span>Phone</span><span>{data.phone}</span></div> : null}
      {data.items ? <div className="rc-kv"><span>For</span><span>{data.items}</span></div> : null}
      {data.note ? <div className="rc-sm" style={{ marginTop: '1mm' }}>{data.note}</div> : null}

      <div className="rc-rule" />
      <div className="rc-kv"><span>Price</span><span className="rc-num">{formatMoney(data.price, false)}</span></div>
      <div className="rc-kv"><span>Advance paid</span><span className="rc-num">− {formatMoney(data.advance, false)}</span></div>
      <div className="rc-kv"><span>Financed</span><span className="rc-num">{formatMoney(data.financed, false)}</span></div>
      <div className="rc-kv"><span>Interest</span><span className="rc-num">+ {formatMoney(data.interest, false)}</span></div>
      <div className="rc-total"><span>TO PAY</span><span>{formatMoney(data.total)}</span></div>
      <div className="rc-center rc-strong">{data.months} × {formatMoney(data.monthly)}</div>

      <div className="rc-rule" />
      <div className="rc-item rc-head-row">
        <span>Instalment</span>
        <span className="rc-num">Amount</span>
      </div>

      {data.dues.map((d) => {
        const paid = d.status === 'paid'
        const part = d.status === 'partial'
        // Only what is still owed counts towards the running balance, so a
        // customer can read down the slip and see exactly what is left.
        if (!paid) running -= d.amount - d.paid_amount
        return (
          <div className={`rc-item${paid ? ' rc-struck' : ''}`} key={d.seq}>
            <span className="rc-name">
              {d.seq}. {new Date(d.due_date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
            </span>
            <span className="rc-num rc-strong">{formatMoney(d.amount, false)}</span>
            <span className="rc-sub-line">
              {paid
                ? 'PAID'
                : part
                  ? `part paid ${formatMoney(d.paid_amount, false)} · still ${formatMoney(d.amount - d.paid_amount, false)} · left after: ${formatMoney(Math.max(running, 0), false)}`
                  : `left after: ${formatMoney(Math.max(running, 0), false)}`}
            </span>
          </div>
        )
      })}

      <div className="rc-rule" />
      <div className="rc-kv rc-strong">
        <span>STILL TO PAY</span>
        <span className="rc-num">{formatMoney(Math.max(outstanding, 0))}</span>
      </div>

      <div className="rc-rule" />
      <div className="rc-center rc-sm rc-foot">
        <div>Please bring this slip with every payment</div>
        <div style={{ marginTop: '4mm' }}>Customer ____________ Shop ____________</div>
      </div>
    </div>
  )

  return inline ? body : createPortal(body, document.body)
}
