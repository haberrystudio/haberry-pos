import { getDb, tx } from '../db'
import { currentDay } from './daybook'

export interface HandsetUnit {
  id: number
  model: string
  imei1: string
  imei2: string | null
  variant: string | null
  colour: string | null
  condition: 'new' | 'used' | 'open_box'
  pta_approved: number
  box_included: number
  cost: number
  sale_price: number
  warranty_months: number
  status: string
  note: string | null
  created_at: string
}

export function listHandsets(search = '', status = 'in_stock'): HandsetUnit[] {
  const db = getDb()
  const q = `%${search.trim()}%`
  if (!search.trim()) {
    return db
      .prepare(`SELECT * FROM handset_units ${status === 'all' ? '' : 'WHERE status = ?'} ORDER BY id DESC LIMIT 200`)
      .all(...(status === 'all' ? [] : [status])) as unknown as HandsetUnit[]
  }
  return db
    .prepare(
      `SELECT * FROM handset_units
        WHERE model LIKE ? OR imei1 LIKE ? OR imei2 LIKE ?
        ORDER BY id DESC LIMIT 200`
    )
    .all(q, q, q) as unknown as HandsetUnit[]
}

/** Everything known about one IMEI: bought from, sold to, on a plan, repossessed. */
export function imeiHistory(imei: string): {
  unit: HandsetUnit | null
  purchase: unknown | null
  invoice: unknown | null
  receivable: unknown | null
} {
  const db = getDb()
  const unit = (db.prepare('SELECT * FROM handset_units WHERE imei1 = ? OR imei2 = ?').get(imei, imei) as unknown as
    | HandsetUnit
    | undefined) ?? null
  if (!unit) return { unit: null, purchase: null, invoice: null, receivable: null }
  return {
    unit,
    purchase: db.prepare('SELECT * FROM public_purchases WHERE handset_unit_id = ?').get(unit.id) ?? null,
    invoice: db
      .prepare('SELECT i.*, c.name AS customer_name FROM invoices i LEFT JOIN customers c ON c.id = i.customer_id WHERE i.id = (SELECT invoice_id FROM handset_units WHERE id = ?)')
      .get(unit.id) ?? null,
    receivable: db
      .prepare('SELECT * FROM receivables WHERE id = (SELECT receivable_id FROM handset_units WHERE id = ?)')
      .get(unit.id) ?? null
  }
}

export interface HandsetInput {
  id?: number
  model: string
  imei1: string
  imei2?: string | null
  variant?: string | null
  colour?: string | null
  condition?: 'new' | 'used' | 'open_box'
  pta_approved?: boolean
  box_included?: boolean
  cost: number
  sale_price: number
  warranty_months?: number
  note?: string | null
}

export function saveHandset(input: HandsetInput): number {
  const db = getDb()
  if (!input.imei1.trim()) throw new Error('IMEI likhein')
  if (input.id) {
    db.prepare(
      `UPDATE handset_units SET model=?, imei1=?, imei2=?, variant=?, colour=?, condition=?,
             pta_approved=?, box_included=?, cost=?, sale_price=?, warranty_months=?, note=? WHERE id=?`
    ).run(
      input.model,
      input.imei1.trim(),
      input.imei2?.trim() || null,
      input.variant ?? null,
      input.colour ?? null,
      input.condition ?? 'new',
      input.pta_approved === false ? 0 : 1,
      input.box_included === false ? 0 : 1,
      input.cost,
      input.sale_price,
      input.warranty_months ?? 0,
      input.note ?? null,
      input.id
    )
    return input.id
  }
  const info = db
    .prepare(
      `INSERT INTO handset_units
         (model, imei1, imei2, variant, colour, condition, pta_approved, box_included,
          cost, sale_price, warranty_months, status, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'in_stock', ?, ?)`
    )
    .run(
      input.model,
      input.imei1.trim(),
      input.imei2?.trim() || null,
      input.variant ?? null,
      input.colour ?? null,
      input.condition ?? 'new',
      input.pta_approved === false ? 0 : 1,
      input.box_included === false ? 0 : 1,
      input.cost,
      input.sale_price,
      input.warranty_months ?? 0,
      input.note ?? null,
      new Date().toISOString()
    )
  return Number(info.lastInsertRowid)
}

/**
 * Buying a used set from a walk-in customer. The seller's CNIC and the IMEI are
 * recorded together, which is the register shops keep anyway — and the thing
 * that answers a question about a stolen set months later.
 */
export function buyFromPublic(
  p: {
    handset: HandsetInput
    seller_name: string
    cnic?: string
    phone?: string
    address?: string
    amount: number
    account_id: number
  },
  userId: number
): number {
  const db = getDb()
  if (!p.seller_name.trim()) throw new Error('Bechne wale ka naam likhein')
  return tx(() => {
    const unitId = saveHandset({ ...p.handset, cost: p.amount })
    const day = currentDay(userId)
    db.prepare(
      `INSERT INTO public_purchases (handset_unit_id, seller_name, cnic, phone, address, amount, account_id, user_id, at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      unitId,
      p.seller_name.trim(),
      p.cnic ?? null,
      p.phone ?? null,
      p.address ?? null,
      p.amount,
      p.account_id,
      userId,
      new Date().toISOString()
    )
    db.prepare('UPDATE accounts SET current_balance = current_balance - ? WHERE id = ?').run(p.amount, p.account_id)
    db.prepare(
      `INSERT INTO cash_movements (day_id, account_id, direction, amount, category, ref_type, ref_id, note, user_id, at)
       VALUES (?, ?, 'out', ?, 'handset_purchase', 'handset', ?, ?, ?, ?)`
    ).run(day.id, p.account_id, p.amount, unitId, `${p.handset.model} kharida`, userId, new Date().toISOString())
    return unitId
  })
}

export function markSold(unitId: number, invoiceId: number | null, receivableId: number | null): void {
  getDb()
    .prepare("UPDATE handset_units SET status = ?, invoice_id = ?, receivable_id = ? WHERE id = ?")
    .run(receivableId ? 'on_installment' : 'sold', invoiceId, receivableId, unitId)
}

export function repossess(unitId: number, backToStock: boolean): void {
  getDb()
    .prepare('UPDATE handset_units SET status = ? WHERE id = ?')
    .run(backToStock ? 'in_stock' : 'repossessed', unitId)
}
