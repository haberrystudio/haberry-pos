import { getDb, tx } from '../db'
import { MOVEMENTS, IS_MOBILE } from './movements'

export interface SaleLine {
  product_id: number | null
  /** Set instead of product_id when the line is a handset. */
  handset_unit_id?: number | null
  name: string
  qty: number
  /** What is actually being charged, after any negotiation. Paisa. */
  unit_price: number
  /** The catalogue price, kept so the discount report can tell the difference. */
  original_price: number
  discount: number
}

export interface SalePayment {
  /** Null when the line is udhaar — credit has no account to land in. */
  account_id: number | null
  amount: number
  is_credit?: boolean
  reference?: string | null
}

/** Terms agreed at the counter when a set goes out on instalments. */
export interface InstallmentTerms {
  months: number
  /** Interest, as a rupee amount added to what is financed. */
  markup: number
  /** Day of the month each instalment falls due. */
  due_day: number
}

export interface SaleInput {
  lines: SaleLine[]
  payments: SalePayment[]
  bill_discount: number
  round_off: number
  customer_id?: number | null
  /** Present when the credit portion is a scheduled plan, not open udhaar. */
  installment?: InstallmentTerms | null
  /** What the debt is for, in the shopkeeper's own words. */
  credit_note?: string | null
}

export interface SaleResult {
  invoice_id: number
  no: string
  total: number
  profit: number
}

function nextInvoiceNo(): string {
  const db = getDb()
  const row = db.prepare("SELECT value FROM settings WHERE key = 'invoice_counter'").get() as unknown as
    | { value: string }
    | undefined
  // Take whichever is higher: the counter, or the highest number already used.
  // If the two ever drift apart — a restored backup, an imported database — the
  // counter alone would hand out a number that exists and the sale would fail
  // at the very last step, after the customer has paid.
  const highest = (db
    .prepare("SELECT COALESCE(MAX(CAST(no AS INTEGER)), 0) AS n FROM invoices")
    .get() as unknown as { n: number }).n
  const next = Math.max(Number(row?.value ?? 1000), highest) + 1
  db.prepare(
    "INSERT INTO settings (key, value) VALUES ('invoice_counter', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
  ).run(String(next))
  return String(next)
}

/**
 * Records a sale: the bill, its lines, the payments, the stock that left the
 * shelf and the money that entered an account — all in one transaction. A
 * half-written sale would leave stock and cash disagreeing, which is the one
 * thing a shop can never reconcile after the fact.
 */
export function recordSale(input: SaleInput, userId: number): SaleResult {
  const db = getDb()
  if (input.lines.length === 0) throw new Error('Bill khali hai')

  return tx(() => {
    const now = new Date().toISOString()

    if (input.bill_discount || input.round_off) throw new Error('Use final item prices for accurate returns.')
    if (!input.payments.length || input.payments.some(p => !Number.isSafeInteger(p.amount) || p.amount < 0 ||
      (!p.is_credit && !p.account_id))) throw new Error('Invalid payment')
    let subtotal = 0
    let costTotal = 0
    const prepared = input.lines.map((l) => {
      if (!Number.isSafeInteger(l.qty) || l.qty <= 0 || !Number.isSafeInteger(l.unit_price) ||
          l.unit_price < 0 || l.discount || !Number.isSafeInteger(l.qty * l.unit_price))
        throw new Error('Check quantity and final unit price')
      if (l.handset_unit_id && l.qty !== 1) throw new Error('One unit per serial number')
      const lineTotal = l.qty * l.unit_price - l.discount
      // Cost comes from the moving average at this moment and is frozen onto
      // the line, so a later purchase cannot rewrite today's profit.
      // A handset's cost is known exactly for that unit, so it is used as-is.
      // Averaging a phone would throw away information the shop already has.
      const cost = l.handset_unit_id
        ? ((db.prepare('SELECT cost FROM handset_units WHERE id = ?').get(l.handset_unit_id) as unknown as
            | { cost: number }
            | undefined)?.cost ?? 0)
        : l.product_id
          ? ((db.prepare('SELECT avg_cost FROM products WHERE id = ?').get(l.product_id) as unknown as
              | { avg_cost: number }
              | undefined)?.avg_cost ?? 0)
          : 0
      subtotal += lineTotal
      costTotal += cost * l.qty
      return { ...l, lineTotal, cost, lineProfit: lineTotal - cost * l.qty }
    })

    const total = subtotal - input.bill_discount + input.round_off
    const paid = input.payments.reduce((s, p) => s + p.amount, 0)
    if (paid !== total) throw new Error(`Payment Rs ${paid / 100} bill Rs ${total / 100} se match nahi karta`)

    const credit = input.payments.filter((p) => p.is_credit).reduce((s, p) => s + p.amount, 0)
    // A customer is optional on a normal sale and required only here: an
    // anonymous debt is a debt nobody can collect.
    if (credit > 0 && !input.customer_id) throw new Error('Udhaar ke liye customer chunna zaroori hai')

    const profit = subtotal - input.bill_discount - costTotal
    const no = nextInvoiceNo()

    const inv = db
      .prepare(
        `INSERT INTO invoices (no, customer_id, subtotal, discount, round_off, total,
                               cost_total, profit, status, user_id, at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'final', ?, ?)`
      )
      .run(
        no,
        input.customer_id ?? null,
        subtotal,
        input.bill_discount,
        input.round_off,
        total,
        costTotal,
        profit,
        userId,
        now
      )
    const invoiceId = Number(inv.lastInsertRowid)

    for (const l of prepared) {
      db.prepare(
        `INSERT INTO invoice_items (invoice_id, product_id, handset_unit_id, name_snapshot, qty, unit_price,
                                    original_price, price_overridden, discount, line_total,
                                    cost_snapshot, line_profit)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        invoiceId,
        l.product_id,
        l.handset_unit_id ?? null,
        l.name,
        l.qty,
        l.unit_price,
        l.original_price,
        l.unit_price !== l.original_price ? 1 : 0,
        l.discount,
        l.lineTotal,
        l.cost,
        l.lineProfit
      )

      if (l.handset_unit_id) {
        // The unit leaves stock by changing state, not by a quantity going down.
        //
        // The price it actually went out at is written back onto the set. A
        // phone is usually entered with a cost and no asking price, because the
        // figure is argued out at the counter, and without this the Sold list
        // showed every set as zero.
        const sold = db.prepare(
          "UPDATE handset_units SET status = 'sold', invoice_id = ?, sale_price = ? WHERE id = ? AND status = 'in_stock'"
        ).run(invoiceId, l.unit_price, l.handset_unit_id)
        if (!sold.changes) throw new Error('Serial number already sold')
      }

      if (l.product_id) {
        const product = db.prepare('SELECT type FROM products WHERE id=? AND active=1').get(l.product_id)
        if (!product) throw new Error('Product unavailable')
        if (product.type !== 'stocked') continue
        const updated = db.prepare('UPDATE products SET qty = qty - ? WHERE id = ? AND qty >= ?')
          .run(l.qty, l.product_id, l.qty)
        if (!updated.changes) throw new Error(l.name + ': insufficient stock. Reduce quantity or receive stock.')
        db.prepare(
          `INSERT INTO stock_movements (product_id, type, qty_delta, ref_type, ref_id, user_id, at)
           VALUES (?, 'sale', ?, 'invoice', ?, ?, ?)`
        ).run(l.product_id, -l.qty, invoiceId, userId, now)
      }
    }

    for (const p of input.payments) {
      db.prepare(
        'INSERT INTO invoice_payments (invoice_id, account_id, is_credit, amount, reference) VALUES (?, ?, ?, ?, ?)'
      ).run(invoiceId, p.is_credit ? null : p.account_id, p.is_credit ? 1 : 0, p.amount, p.reference ?? null)
      if (!p.is_credit && p.account_id) {
        // Money in: the account the customer paid into goes up.
        db.prepare('UPDATE accounts SET current_balance = current_balance + ? WHERE id = ?').run(p.amount, p.account_id)
      }
    }

    if (credit > 0 && input.customer_id) {
      const terms = input.installment
      // Interest is charged on what is actually financed — the price left after
      // the advance — never on the part already paid.
      const markup = terms ? Math.max(terms.markup, 0) : 0
      const totalDue = credit + markup

      const receivable = db
        .prepare(
          `INSERT INTO receivables
             (customer_id, given_by_user_id, origin_invoice_id, principal, markup, total_due,
              paid_amount, balance, mode, status, note, opened_at)
           VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, 'open', ?, ?)`
        )
        .run(
          input.customer_id,
          userId,
          invoiceId,
          credit,
          markup,
          totalDue,
          totalDue,
          terms ? 'scheduled' : 'open',
          input.credit_note?.trim() || null,
          now
        )
      const receivableId = Number(receivable.lastInsertRowid)

      if (terms) {
        if (terms.months < 1) throw new Error('Choose how many months')
        // Whole rupees, matching what the counter quoted.
        const monthly = Math.ceil(totalDue / terms.months / 100) * 100
        const start = new Date()
        const planId = Number(
          db
            .prepare(
              `INSERT INTO repayment_plans
                 (receivable_id, months, monthly_amount, down_payment, start_date, due_day,
                  late_fee_type, late_fee_amount, created_from_balance, status, created_at)
               VALUES (?, ?, ?, ?, ?, ?, 'none', 0, ?, 'active', ?)`
            )
            .run(
              receivableId,
              terms.months,
              monthly,
              // The advance is whatever was paid to an account on this bill.
              input.payments.filter((p) => !p.is_credit).reduce((s2, p) => s2 + p.amount, 0),
              start.toISOString().slice(0, 10),
              terms.due_day,
              totalDue,
              now
            ).lastInsertRowid
        )
        // The last instalment absorbs the rounding, so the dues always add up
        // to the balance exactly.
        let left = totalDue
        for (let i = 0; i < terms.months; i++) {
          const due = new Date(start.getFullYear(), start.getMonth() + i + 1, terms.due_day)
          const amount = Math.min(monthly, left)
          left -= amount
          db.prepare('INSERT INTO repayment_dues (plan_id, seq, due_date, amount) VALUES (?, ?, ?, ?)').run(
            planId,
            i + 1,
            due.toISOString().slice(0, 10),
            amount
          )
        }
      }

      // customers.balance is derived from open receivables, never hand-edited.
      db.prepare('UPDATE customers SET balance = balance + ? WHERE id = ?').run(totalDue, input.customer_id)

      // A phone that goes out on credit is attached to the debt, so the IMEI
      // history shows which set is with which customer and on what terms.
      for (const l of input.lines) {
        if (!l.handset_unit_id) continue
        db.prepare("UPDATE handset_units SET status = 'on_installment', receivable_id = ? WHERE id = ?").run(
          receivableId,
          l.handset_unit_id
        )
      }
    }

    return { invoice_id: invoiceId, no, total, profit }
  })
}

export function holdBill(label: string, payload: unknown, userId: number): number {
  const info = getDb()
    .prepare('INSERT INTO held_bills (label, payload, user_id, created_at) VALUES (?, ?, ?, ?)')
    .run(label, JSON.stringify(payload), userId, new Date().toISOString())
  return Number(info.lastInsertRowid)
}

export function listHeldBills(): { id: number; label: string; payload: string; created_at: string }[] {
  return getDb()
    .prepare('SELECT id, label, payload, created_at FROM held_bills ORDER BY id DESC')
    .all() as unknown as { id: number; label: string; payload: string; created_at: string }[]
}

export function releaseHeldBill(id: number): void {
  getDb().prepare('DELETE FROM held_bills WHERE id = ?').run(id)
}

export interface InvoiceSummary {
  id: number
  no: string
  total: number
  profit: number
  at: string
  items: number
}

export interface HistoryRow {
  id: number
  no: string
  total: number
  profit: number
  at: string
  items: number
  status: string
  customer_name: string | null
  cashier: string | null
  returned: number
}

/** Bill history with search — the spine of every real POS. */
export function salesHistory(search = '', limit = 200): HistoryRow[] {
  const db = getDb()
  const q = `%${search.trim()}%`
  const where = search.trim()
    ? "WHERE (i.no LIKE ? OR c.name LIKE ?)"
    : ''
  const args = search.trim() ? [q, q, limit] : [limit]
  return db
    .prepare(
      `SELECT i.id, i.no, i.total, i.profit, i.at, i.status,
              c.name AS customer_name, u.name AS cashier,
              (SELECT COUNT(*) FROM invoice_items t WHERE t.invoice_id = i.id) AS items,
              (SELECT COALESCE(SUM(t.returned_qty),0) FROM invoice_items t WHERE t.invoice_id = i.id) AS returned
         FROM invoices i
         LEFT JOIN customers c ON c.id = i.customer_id
         LEFT JOIN users u ON u.id = i.user_id
         ${where}
        ORDER BY i.id DESC LIMIT ?`
    )
    .all(...args) as unknown as HistoryRow[]
}

export function invoiceDetail(id: number): { invoice: unknown; items: unknown[]; payments: unknown[] } {
  const db = getDb()
  return {
    invoice: db
      .prepare('SELECT i.*, c.name AS customer_name, u.name AS cashier FROM invoices i LEFT JOIN customers c ON c.id=i.customer_id LEFT JOIN users u ON u.id=i.user_id WHERE i.id = ?')
      .get(id),
    items: db.prepare('SELECT * FROM invoice_items WHERE invoice_id = ?').all(id),
    payments: db
      .prepare('SELECT p.*, a.name AS account_name FROM invoice_payments p LEFT JOIN accounts a ON a.id=p.account_id WHERE p.invoice_id = ?')
      .all(id)
  }
}

export function recentInvoices(limit = 20): InvoiceSummary[] {
  return getDb()
    .prepare(
      `SELECT i.id, i.no, i.total, i.profit, i.at,
              (SELECT COUNT(*) FROM invoice_items t WHERE t.invoice_id = i.id) AS items
         FROM invoices i WHERE i.status = 'final' ORDER BY i.id DESC LIMIT ?`
    )
    .all(limit) as unknown as InvoiceSummary[]
}

export interface TodaySummary {
  count: number
  sales: number
  profit: number
  /** Handsets, kept apart from the rest of the counter. */
  mobile_count: number
  mobile_sales: number
  mobile_profit: number
  /** Everything that is not a handset. */
  shop_sales: number
  shop_profit: number
}

/**
 * Today's takings, with handsets separated out.
 *
 * One phone can carry more margin than a week of accessories, so a single
 * profit figure tells the owner nothing: a good day for chargers and cables
 * disappears next to one Redmi, and a day with no phones looks like a collapse.
 * They are counted apart so each can be read on its own.
 */
export function todaySummary(): TodaySummary {
  const db = getDb()
  // Bills are counted from the invoices themselves; money is counted from the
  // movements, so a refund given today lands on today rather than on the day
  // the goods were originally sold.
  const bills = db
    .prepare(
      `SELECT COUNT(*) AS count FROM invoices
        WHERE status = 'final' AND date(at, 'localtime') = date('now','localtime')`
    )
    .get() as unknown as { count: number }

  const m = db
    .prepare(
      `SELECT COALESCE(SUM(sales),0)  AS sales,
              COALESCE(SUM(profit),0) AS profit,
              COALESCE(SUM(CASE WHEN ${IS_MOBILE} THEN sales  ELSE 0 END),0) AS mobile_sales,
              COALESCE(SUM(CASE WHEN ${IS_MOBILE} THEN profit ELSE 0 END),0) AS mobile_profit,
              COALESCE(SUM(CASE WHEN ${IS_MOBILE} THEN qty    ELSE 0 END),0) AS mobile_count
         FROM (${MOVEMENTS})
        WHERE date(at, 'localtime') = date('now','localtime')`
    )
    .get() as unknown as {
      sales: number
      profit: number
      mobile_sales: number
      mobile_profit: number
      mobile_count: number
    }

  return {
    count: bills.count,
    sales: m.sales,
    profit: m.profit,
    mobile_count: m.mobile_count,
    mobile_sales: m.mobile_sales,
    mobile_profit: m.mobile_profit,
    shop_sales: m.sales - m.mobile_sales,
    shop_profit: m.profit - m.mobile_profit
  }
}
