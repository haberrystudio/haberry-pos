import { createPortal } from 'react-dom'
import type { JSX } from 'react'
import { CodeImage } from './CodeImage'
import { ReceiptHead, type ShopInfo } from './ReceiptHead'
import { formatMoney } from '../lib/money'
import { paperStyle, receiptOptions } from '../lib/receipt'

export interface ReceiptData {
  no: string
  at: Date
  lines: { name: string; qty: number; unit_price: number; original_price?: number }[]
  subtotal: number
  discount: number
  total: number
  payments: { name: string; amount: number }[]
  cashier: string
  customer?: string | null
  tendered?: number | null
  change?: number | null
}

export type { ShopInfo }

/**
 * An 80 mm thermal receipt.
 *
 * Thermal printing is not screen printing. Solid fills and heavy rules take a
 * long time to burn, smear on cheap paper and drain the head, so separation is
 * done with dashed rules and space instead. Everything is left- or
 * right-aligned to fixed columns because a thermal head prints a fixed grid —
 * anything centred mid-line drifts as the paper feeds.
 */
export function Receipt({
  data,
  shop,
  inline = false
}: {
  data: ReceiptData
  shop: ShopInfo
  /** Rendered in place for a preview, rather than into the print portal. */
  inline?: boolean
}): JSX.Element {
  const saved = data.lines.reduce(
    (s, l) => s + Math.max((l.original_price ?? l.unit_price) - l.unit_price, 0) * l.qty,
    0
  )
  const itemCount = data.lines.reduce((s, l) => s + l.qty, 0)

  const opts = receiptOptions()

  const body = (
    <div
      className={inline ? 'receipt' : 'print-area receipt'}
      style={paperStyle(opts)}
      aria-hidden={inline ? undefined : true}
    >
      <ReceiptHead shop={shop} />

      <div className="rc-rule" />

      <div className="rc-kv"><span>Invoice</span><span className="rc-strong">#{data.no}</span></div>
      <div className="rc-kv">
        <span>Date</span>
        <span>{data.at.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</span>
      </div>
      <div className="rc-kv"><span>Served by</span><span>{data.cashier}</span></div>
      {data.customer ? <div className="rc-kv"><span>Customer</span><span>{data.customer}</span></div> : null}

      <div className="rc-rule" />

      <div className="rc-item rc-head-row">
        <span>Item</span>
        <span className="rc-num">Amount</span>
      </div>

      {data.lines.map((l, i) => (
        <div className="rc-item" key={i}>
          {/* Name gets its own line so a long product never squeezes the
              amount off the right edge. */}
          <span className="rc-name">{l.name}</span>
          <span className="rc-num rc-strong">{formatMoney(l.qty * l.unit_price, false)}</span>
          <span className="rc-sub-line">
            {l.qty} × {formatMoney(l.unit_price, false)}
            {l.original_price && l.original_price > l.unit_price
              ? `   (was ${formatMoney(l.original_price, false)})`
              : ''}
          </span>
        </div>
      ))}

      <div className="rc-rule" />

      <div className="rc-kv"><span>Subtotal ({itemCount} {itemCount === 1 ? 'item' : 'items'})</span>
        <span className="rc-num">{formatMoney(data.subtotal, false)}</span></div>
      {data.discount > 0 ? (
        <div className="rc-kv"><span>Discount</span><span className="rc-num">− {formatMoney(data.discount, false)}</span></div>
      ) : null}

      <div className="rc-total"><span>TOTAL</span><span>{formatMoney(data.total)}</span></div>

      {data.payments.map((p, i) => (
        <div className="rc-kv" key={i}><span>{p.name}</span><span className="rc-num">{formatMoney(p.amount, false)}</span></div>
      ))}
      {data.tendered ? (
        <>
          <div className="rc-kv"><span>Cash received</span><span className="rc-num">{formatMoney(data.tendered, false)}</span></div>
          <div className="rc-kv rc-strong"><span>Change</span><span className="rc-num">{formatMoney(data.change ?? 0, false)}</span></div>
        </>
      ) : null}

      {saved > 0 ? (
        <>
          <div className="rc-rule" />
          <div className="rc-center rc-strong">You saved {formatMoney(saved)}</div>
        </>
      ) : null}

      <div className="rc-rule" />

      {/* Scannable on the Returns screen — the customer hands back the receipt
          and the bill comes straight up, no typing. */}
      <div className="rc-center">
        <CodeImage value={data.no} symbology="code128" widthMm={60} heightMm={22} />
      </div>

      <div className="rc-center rc-sm rc-foot">
        <div className="rc-strong">{shop.receipt_footer || 'Thank you!'}</div>
        {opts.showPolicy ? (
          <>
            {opts.policy1 ? <div>{opts.policy1}</div> : null}
            {opts.policy2 ? <div>{opts.policy2}</div> : null}
          </>
        ) : null}
      </div>
    </div>
  )

  return inline ? body : createPortal(body, document.body)
}
