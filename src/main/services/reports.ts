import { app } from 'electron'
import { existsSync, mkdirSync, copyFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { getDb } from '../db'
import { MOVEMENTS, IS_MOBILE } from './movements'

export interface Range {
  from: string // YYYY-MM-DD
  to: string
}

function num(v: unknown): number {
  return Number((v as { n: number } | undefined)?.n ?? 0)
}

/**
 * Profit, honestly. Booked profit counts everything sold; cash-realized strips
 * out the credit still unpaid — a shop with a fat khata book reads as
 * profitable while having no cash in the drawer.
 */
export function profitAndLoss(r: Range): {
  goods_margin: number
  /** Refunds given in this period, on the day they were given. */
  returned_total: number
  /** The handset share of goods_margin, and the rest of the shop's. */
  mobile_margin: number
  mobile_sales: number
  other_margin: number
  other_sales: number
  service_margin: number
  expenses: number
  withdrawals: number
  salaries: number
  booked_profit: number
  credit_given: number
  credit_recovered: number
  cash_realized: number
  sales_total: number
  bill_count: number
} {
  const db = getDb()
  const p = [r.from, r.to] as const

  // Sales and margin are read from the movements, where a return is its own
  // dated row, so refunds come off the day they were given rather than the day
  // the goods first went out.
  const goods = db
    .prepare(
      `SELECT COALESCE(SUM(sales),0)  AS sales,
              COALESCE(SUM(profit),0) AS margin,
              COALESCE(SUM(CASE WHEN ${IS_MOBILE} THEN sales  ELSE 0 END),0) AS mobile_sales,
              COALESCE(SUM(CASE WHEN ${IS_MOBILE} THEN profit ELSE 0 END),0) AS mobile_margin,
              COALESCE(SUM(CASE WHEN is_return = 1 THEN -sales ELSE 0 END),0) AS returned
         FROM (${MOVEMENTS}) WHERE date(at,'localtime') BETWEEN ? AND ?`
    )
    .get(...p) as unknown as {
      sales: number; margin: number; mobile_sales: number; mobile_margin: number; returned: number
    }
  const goods_margin = Number(goods?.margin ?? 0)
  const sales_total = Number(goods?.sales ?? 0)
  const returned_total = Number(goods?.returned ?? 0)
  const bill_count = num(
    db.prepare("SELECT COUNT(*) AS n FROM invoices WHERE status='final' AND date(at,'localtime') BETWEEN ? AND ?").get(...p)
  )
  // Handsets, split out of the goods figure. The bottom line still counts them:
  // a profit and loss that quietly omitted a whole department would be wrong.
  // This is a breakdown, so the owner can see which half earned the money.
  const mobile_margin = Number(goods?.mobile_margin ?? 0)
  const mobile_sales = Number(goods?.mobile_sales ?? 0)

  const service_margin = num(
    db.prepare("SELECT COALESCE(SUM(margin),0) AS n FROM service_txns WHERE date(at,'localtime') BETWEEN ? AND ?").get(...p)
  )
  const expenses = num(
    db
      .prepare(
        `SELECT COALESCE(SUM(e.amount),0) AS n FROM expenses e
           LEFT JOIN expense_categories c ON c.id = e.category_id
          WHERE COALESCE(c.is_owner_withdrawal,0) = 0 AND date(e.at,'localtime') BETWEEN ? AND ?`
      )
      .get(...p)
  )
  const withdrawals = num(
    db
      .prepare(
        `SELECT COALESCE(SUM(e.amount),0) AS n FROM expenses e
           JOIN expense_categories c ON c.id = e.category_id
          WHERE c.is_owner_withdrawal = 1 AND date(e.at,'localtime') BETWEEN ? AND ?`
      )
      .get(...p)
  )
  const salaries = num(
    db
      .prepare("SELECT COALESCE(SUM(net),0) AS n FROM payroll_lines l JOIN payroll_runs pr ON pr.id = l.run_id WHERE pr.status='paid' AND date(pr.run_at,'localtime') BETWEEN ? AND ?")
      .get(...p)
  )
  const credit_given = num(
    db.prepare("SELECT COALESCE(SUM(total_due),0) AS n FROM receivables WHERE date(opened_at,'localtime') BETWEEN ? AND ?").get(...p)
  )
  const credit_recovered = num(
    db.prepare("SELECT COALESCE(SUM(amount),0) AS n FROM credit_payments WHERE date(at,'localtime') BETWEEN ? AND ?").get(...p)
  )

  const booked_profit = goods_margin + service_margin - expenses - salaries
  const outstanding = num(db.prepare("SELECT COALESCE(SUM(balance),0) AS n FROM receivables WHERE status='open'").get())
  return {
    goods_margin,
    returned_total,
    mobile_margin,
    mobile_sales,
    other_margin: goods_margin - mobile_margin,
    other_sales: sales_total - mobile_sales,
    service_margin,
    expenses,
    withdrawals,
    salaries,
    booked_profit,
    credit_given,
    credit_recovered,
    cash_realized: booked_profit - outstanding,
    sales_total,
    bill_count
  }
}

export type Grouping = 'day' | 'week' | 'month'

/** SQLite has no week-start helper, so the group key is built explicitly. */
function groupExpr(g: Grouping, col = 'i.at'): string {
  if (g === 'month') return `strftime('%Y-%m', ${col}, 'localtime')`
  if (g === 'week') return `strftime('%Y-W%W', ${col}, 'localtime')`
  return `date(${col}, 'localtime')`
}

/** Which half of the shop a report is about. */
export type Dept = 'all' | 'mobile' | 'other'

function deptFilter(d: Dept): string {
  if (d === 'mobile') return `AND ${IS_MOBILE}`
  if (d === 'other') return 'AND handset_unit_id IS NULL'
  return ''
}

/** Sales over time, for the trend the owner actually asks about. */
export function salesByPeriod(
  r: Range,
  g: Grouping,
  dept: Dept = 'all'
): { period: string; bills: number; sales: number; profit: number }[] {
  // Counted from the movements so a refund lands in the period it was given,
  // and so mobile sets can be read on their own.
  return getDb()
    .prepare(
      `SELECT ${groupExpr(g, 'at')} AS period,
              COUNT(*) AS bills,
              COALESCE(SUM(sales),0)  AS sales,
              COALESCE(SUM(profit),0) AS profit
         FROM (${MOVEMENTS})
        WHERE date(at,'localtime') BETWEEN ? AND ? ${deptFilter(dept)}
        GROUP BY period ORDER BY period DESC LIMIT 120`
    )
    .all(r.from, r.to) as unknown as { period: string; bills: number; sales: number; profit: number }[]
}

/** One product, period by period — "is item ne kya kamaya". */
export function productByPeriod(
  r: Range,
  g: Grouping,
  productName?: string,
  dept: Dept = 'all'
): { period: string; name: string; qty: number; sales: number; profit: number }[] {
  const filter = productName?.trim() ? 'AND name LIKE ?' : ''
  const args: (string | number)[] = [r.from, r.to]
  if (productName?.trim()) args.push(`%${productName.trim()}%`)
  return getDb()
    .prepare(
      `SELECT ${groupExpr(g, 'at')} AS period, name,
              SUM(qty) AS qty, SUM(sales) AS sales, SUM(profit) AS profit
         FROM (${MOVEMENTS})
        WHERE date(at,'localtime') BETWEEN ? AND ? ${deptFilter(dept)} ${filter}
        GROUP BY period, name
        ORDER BY period DESC, profit DESC LIMIT 300`
    )
    .all(...args) as unknown as { period: string; name: string; qty: number; sales: number; profit: number }[]
}

/**
 * Sales made below cost. line_profit is already negative on these — this pulls
 * them out so a loss is something the owner sees rather than something buried
 * in an average.
 */
export function lossMaking(r: Range): {
  name: string
  qty: number
  sold_for: number
  cost: number
  loss: number
  at: string
  cashier: string
}[] {
  return getDb()
    .prepare(
      `SELECT it.name_snapshot AS name, it.qty, it.line_total AS sold_for,
              it.cost_snapshot * it.qty AS cost, it.line_profit AS loss,
              i.at, COALESCE(u.name,'—') AS cashier
         FROM invoice_items it
         JOIN invoices i ON i.id = it.invoice_id
         LEFT JOIN users u ON u.id = i.user_id
        WHERE i.status='final' AND it.line_profit < 0
          AND date(i.at,'localtime') BETWEEN ? AND ?
        ORDER BY it.line_profit LIMIT 100`
    )
    .all(r.from, r.to) as unknown as {
    name: string
    qty: number
    sold_for: number
    cost: number
    loss: number
    at: string
    cashier: string
  }[]
}

export function topProducts(
  r: Range,
  limit = 15,
  dept: Dept = 'all'
): { name: string; qty: number; sales: number; profit: number }[] {
  return getDb()
    .prepare(
      `SELECT name, SUM(qty) AS qty, SUM(sales) AS sales, SUM(profit) AS profit
         FROM (${MOVEMENTS})
        WHERE date(at,'localtime') BETWEEN ? AND ? ${deptFilter(dept)}
        GROUP BY name ORDER BY profit DESC LIMIT ?`
    )
    .all(r.from, r.to, limit) as unknown as { name: string; qty: number; sales: number; profit: number }[]
}

/**
 * Every handset that moved, one row per set.
 *
 * A phone is not a product line: it is a specific unit with an IMEI, a price
 * actually paid for it and a price it actually went out at, so the mobile
 * report is a list of sets rather than a total by model.
 */
export function mobileReport(r: Range): {
  model: string
  imei: string
  condition: string
  sold_at: string
  cost: number
  sold_for: number
  profit: number
  customer: string | null
  status: string
}[] {
  return getDb()
    .prepare(
      `SELECT h.model                        AS model,
              h.imei1                        AS imei,
              h.condition                    AS condition,
              date(i.at,'localtime')         AS sold_at,
              it.cost_snapshot               AS cost,
              it.line_total                  AS sold_for,
              it.line_profit                 AS profit,
              c.name                         AS customer,
              h.status                       AS status
         FROM invoice_items it
         JOIN invoices i      ON i.id = it.invoice_id
         JOIN handset_units h ON h.id = it.handset_unit_id
    LEFT JOIN customers c     ON c.id = i.customer_id
        WHERE i.status='final' AND it.handset_unit_id IS NOT NULL
          AND date(i.at,'localtime') BETWEEN ? AND ?
        ORDER BY i.at DESC LIMIT 300`
    )
    .all(r.from, r.to) as unknown as {
      model: string
      imei: string
      condition: string
      sold_at: string
      cost: number
      sold_for: number
      profit: number
      customer: string | null
      status: string
    }[]
}

export function byCashier(r: Range): { name: string; bills: number; sales: number; discount: number }[] {
  return getDb()
    .prepare(
      `SELECT COALESCE(u.name,'—') AS name, COUNT(*) AS bills, COALESCE(SUM(i.total),0) AS sales,
              COALESCE(SUM(i.discount),0) AS discount
         FROM invoices i LEFT JOIN users u ON u.id = i.user_id
        WHERE i.status='final' AND date(i.at,'localtime') BETWEEN ? AND ?
        GROUP BY u.name ORDER BY sales DESC`
    )
    .all(r.from, r.to) as unknown as { name: string; bills: number; sales: number; discount: number }[]
}

export function serviceBreakdown(r: Range): { kind: string; count: number; principal: number; margin: number }[] {
  return getDb()
    .prepare(
      `SELECT kind, COUNT(*) AS count, COALESCE(SUM(principal),0) AS principal, COALESCE(SUM(margin),0) AS margin
         FROM service_txns WHERE date(at,'localtime') BETWEEN ? AND ?
        GROUP BY kind ORDER BY margin DESC`
    )
    .all(r.from, r.to) as unknown as { kind: string; count: number; principal: number; margin: number }[]
}

export function lowStock(): { name: string; qty: number; low_stock_at: number }[] {
  return getDb()
    .prepare('SELECT name, qty, low_stock_at FROM products WHERE active = 1 AND qty <= low_stock_at ORDER BY qty LIMIT 50')
    .all() as unknown as { name: string; qty: number; low_stock_at: number }[]
}

export function deadStock(): { name: string; qty: number }[] {
  return getDb()
    .prepare(
      `SELECT p.name, p.qty FROM products p
        WHERE p.active = 1 AND p.qty > 0
          AND NOT EXISTS (
            SELECT 1 FROM invoice_items it JOIN invoices i ON i.id = it.invoice_id
             WHERE it.product_id = p.id AND julianday('now') - julianday(i.at) <= 90)
        ORDER BY p.qty DESC LIMIT 50`
    )
    .all() as unknown as { name: string; qty: number }[]
}

// ---------- Backup ----------

function backupDir(): string {
  const dir = join(app.getPath('userData'), 'backups')
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  return dir
}

/**
 * A consistent snapshot via VACUUM INTO — copying the .db file while SQLite is
 * mid-write produces a backup that restores into a corrupt database.
 */
export function backupNow(extraPath?: string): string {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
  const target = join(backupDir(), `haberry-${stamp}.db`)
  getDb().exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`)
  if (extraPath?.trim()) {
    try {
      if (!existsSync(extraPath)) mkdirSync(extraPath, { recursive: true })
      copyFileSync(target, join(extraPath, `haberry-${stamp}.db`))
    } catch (err) {
      throw new Error('Local backup saved at ' + target + '. External copy failed. Check the drive and retry.')
    }
  }
  console.log(`[backup] wrote ${target}`)
  return target
}

export function listBackups(): { name: string; path: string; size: number; at: string }[] {
  const dir = backupDir()
  return readdirSync(dir)
    .filter((f) => f.endsWith('.db'))
    .map((f) => {
      const p = join(dir, f)
      const s = statSync(p)
      return { name: f, path: p, size: s.size, at: s.mtime.toISOString() }
    })
    .sort((a, b) => b.at.localeCompare(a.at))
}

/** Once a day on startup is enough for a shop that closes overnight. */
export function autoBackup(): void {
  const list = listBackups()
  const today = new Date().toISOString().slice(0, 10)
  if (list.some((b) => b.at.slice(0, 10) === today)) return
  try {
    backupNow()
  } catch (err) {
    console.error('[backup] auto backup failed', err)
  }
}
