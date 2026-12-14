import { getDb, tx } from '../db'
import { currentDay } from './daybook'
import { recordSale, type SaleLine } from './sales'

export interface InvoiceLookup {
  invoice: { id: number; no: string; total: number; at: string; customer_name: string | null } | null
  items: {
    id: number
    product_id: number | null
    name_snapshot: string
    qty: number
    returned_qty: number
    unit_price: number
    cost_snapshot: number
  }[]
  payments: { account_id: number | null; is_credit: number; amount: number }[]
}

/** Finds a bill by its printed number — what the customer hands back. */
export function findInvoice(no: string): InvoiceLookup {
  const db = getDb()
  const invoice = (db
    .prepare(
      `SELECT i.id, i.no, i.total, i.at, c.name AS customer_name
         FROM invoices i LEFT JOIN customers c ON c.id = i.customer_id
        WHERE i.no = ? AND i.status = 'final'`
    )
    .get(no.trim()) as unknown as InvoiceLookup['invoice']) ?? null
  if (!invoice) return { invoice: null, items: [], payments: [] }
  return {
    invoice,
    items: db
      .prepare(
        `SELECT id, product_id, name_snapshot, qty, returned_qty, unit_price, cost_snapshot
           FROM invoice_items WHERE invoice_id = ?`
      )
      .all(invoice.id) as unknown as InvoiceLookup['items'],
    payments: db
      .prepare('SELECT account_id, is_credit, amount FROM invoice_payments WHERE invoice_id = ?')
      .all(invoice.id) as unknown as InvoiceLookup['payments']
  }
}

export interface ReturnLine {
  invoice_item_id: number
  qty: number
}

export interface ReturnInput {
  invoice_id: number
  lines: ReturnLine[]
  /** Where the refund comes from, and where an exchange top-up goes. */
  account_id: number
  reason?: string
  /** Items taken instead. Present means this is an exchange, not a refund. */
  exchange?: SaleLine[]
}

export interface ReturnResult {
  return_id: number
  refunded: number
  exchanged: number
  /** Positive: customer still owes. Negative: shop hands money back. */
  difference: number
  new_invoice_no: string | null
}

/**
 * Takes goods back. Stock returns to the shelf, the profit that was booked on
 * those lines is reversed, and the money moves once.
 */
export function recordReturn(input: ReturnInput, userId: number): ReturnResult {
  const db = getDb()
  if (input.lines.length === 0) throw new Error('Nothing selected to return.')

  return tx(() => {
    const now = new Date().toISOString()
    const day = currentDay(userId)

    if (db.prepare('SELECT 1 FROM invoice_payments WHERE invoice_id=? AND is_credit=1').get(input.invoice_id))
      throw new Error('Credit returns require account reconciliation. No cash was refunded.')
    if (new Set(input.lines.map(l => l.invoice_item_id)).size !== input.lines.length)
      throw new Error('Duplicate return line')
    let refund = 0
    let profitBack = 0
    const prepared = input.lines.map((l) => {
      const item = db
        .prepare('SELECT * FROM invoice_items WHERE id = ? AND invoice_id = ?')
        .get(l.invoice_item_id, input.invoice_id) as unknown as
        | {
            id: number
            product_id: number | null
            handset_unit_id: number | null
            name_snapshot: string
            qty: number
            returned_qty: number
            unit_price: number
            cost_snapshot: number
          }
        | undefined
      if (!item) throw new Error('That line is not on this bill.')

      const left = item.qty - item.returned_qty
      if (!Number.isSafeInteger(l.qty) || l.qty <= 0 || l.qty > left) throw new Error(`${item.name_snapshot}: only ${left} can be returned.`)

      const lineTotal = l.qty * item.unit_price
      refund += lineTotal
      profitBack += lineTotal - item.cost_snapshot * l.qty
      return { item, qty: l.qty, lineTotal }
    })

    const isExchange = !!input.exchange?.length
    const ret = db
      .prepare(
        `INSERT INTO returns (invoice_id, kind, refund_amount, refund_profit, account_id, reason, day_id, user_id, at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        input.invoice_id,
        isExchange ? 'exchange' : 'return',
        refund,
        -profitBack,
        input.account_id,
        input.reason ?? null,
        day.id,
        userId,
        now
      )
    const returnId = Number(ret.lastInsertRowid)

    for (const p of prepared) {
      db.prepare(
        `INSERT INTO return_items (return_id, invoice_item_id, product_id, name_snapshot, qty, unit_price, line_total, cost_snapshot)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        returnId,
        p.item.id,
        p.item.product_id,
        p.item.name_snapshot,
        p.qty,
        p.item.unit_price,
        p.lineTotal,
        p.item.cost_snapshot
      )
      db.prepare('UPDATE invoice_items SET returned_qty = returned_qty + ? WHERE id = ?').run(p.qty, p.item.id)

      if (p.item.handset_unit_id) {
        db.prepare("UPDATE handset_units SET status = 'in_stock', invoice_id = NULL WHERE id = ?").run(
          p.item.handset_unit_id
        )
      }

      if (p.item.product_id && db.prepare("SELECT 1 FROM products WHERE id=? AND type='stocked'").get(p.item.product_id)) {
        db.prepare('UPDATE products SET qty = qty + ? WHERE id = ?').run(p.qty, p.item.product_id)
        db.prepare(
          `INSERT INTO stock_movements (product_id, type, qty_delta, ref_type, ref_id, reason, user_id, at)
           VALUES (?, 'return', ?, 'return', ?, ?, ?, ?)`
        ).run(p.item.product_id, p.qty, returnId, input.reason ?? 'Return', userId, now)
      }
    }

    // The bill is left exactly as it was issued.
    //
    // Rewriting it moved the money backwards in time: goods sold on the 23rd
    // and brought back on the 25th made the 23rd's takings shrink days later,
    // so a day that had been closed and counted no longer matched its own
    // report. The return is its own dated event, and every report subtracts it
    // on the day it happened. `returned_qty` above still guards against the
    // same item coming back twice.
    // The refund leaves the account it is paid from.
    db.prepare('UPDATE accounts SET current_balance = current_balance - ? WHERE id = ?').run(refund, input.account_id)

    let exchanged = 0
    let newInvoiceNo: string | null = null
    if (isExchange) {
      // A fresh, ordinary sale — so the replacement items carry their own cost,
      // profit and stock movement instead of hiding inside the return.
      const sale = recordSale(
        {
          lines: input.exchange!,
          payments: [{ account_id: input.account_id, amount: input.exchange!.reduce((s, l) => s + l.qty * l.unit_price - l.discount, 0) }],
          bill_discount: 0,
          round_off: 0
        },
        userId
      )
      exchanged = sale.total
      newInvoiceNo = sale.no
      db.prepare('UPDATE returns SET new_invoice_id = ? WHERE id = ?').run(sale.invoice_id, returnId)
    }

    return {
      return_id: returnId,
      refunded: refund,
      exchanged,
      difference: exchanged - refund,
      new_invoice_no: newInvoiceNo
    }
  })
}

export function recentReturns(limit = 30): unknown[] {
  return getDb()
    .prepare(
      `SELECT r.*, i.no AS bill_no FROM returns r JOIN invoices i ON i.id = r.invoice_id
        ORDER BY r.id DESC LIMIT ?`
    )
    .all(limit)
}
