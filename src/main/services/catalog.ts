import { getDb, tx } from '../db'

export interface Product {
  id: number
  type: 'stocked' | 'service' | 'load' | 'financial'
  name: string
  alt_name: string | null
  category_id: number | null
  category_name?: string | null
  unit: string
  purchase_price: number
  sale_price: number
  min_sale_price: number
  avg_cost: number
  qty: number
  low_stock_at: number
  photo_path: string | null
  active: number
  barcodes?: string
}

const SELECT_PRODUCT = `
  SELECT p.*, c.name AS category_name,
         (SELECT group_concat(b.barcode) FROM product_barcodes b WHERE b.product_id = p.id) AS barcodes
    FROM products p
    LEFT JOIN categories c ON c.id = p.category_id`

export function listProducts(search = ''): Product[] {
  const db = getDb()
  if (!search.trim()) {
    return db
      .prepare(`${SELECT_PRODUCT} WHERE p.active = 1 ORDER BY p.name LIMIT 200`)
      .all() as unknown as Product[]
  }
  const q = `%${search.trim()}%`
  return db
    .prepare(
      `${SELECT_PRODUCT}
        WHERE p.active = 1
          AND (p.name LIKE ? OR p.alt_name LIKE ?
               OR EXISTS (SELECT 1 FROM product_barcodes b WHERE b.product_id = p.id AND b.barcode LIKE ?))
        ORDER BY p.name LIMIT 200`
    )
    .all(q, q, q) as unknown as Product[]
}

/** Exact barcode hit — what the scanner needs. */
export function findByBarcode(barcode: string): Product | null {
  return (
    (getDb()
      .prepare(`${SELECT_PRODUCT} WHERE p.active = 1 AND EXISTS (SELECT 1 FROM product_barcodes b WHERE b.product_id = p.id AND b.barcode = ?)`)
      .get(barcode.trim()) as unknown as Product | undefined) ?? null
  )
}

export interface Sellable {
  kind: 'product' | 'handset'
  id: number
  name: string
  subtitle: string | null
  sale_price: number
  min_sale_price: number
  cost: number
  qty: number
  unit: string
}

/**
 * What the counter can sell: catalogue items and handsets still in stock, in
 * one list. The cashier should not have to know which table a thing lives in.
 */
export function searchSellable(search = ''): Sellable[] {
  const db = getDb()
  const q = `%${search.trim()}%`
  const items = (
    search.trim() ? listProducts(search) : listProducts('')
  ).map<Sellable>((p) => ({
    kind: 'product',
    id: p.id,
    name: p.name,
    subtitle: p.category_name ?? null,
    sale_price: p.sale_price,
    min_sale_price: p.min_sale_price,
    cost: p.avg_cost,
    qty: p.qty,
    unit: p.unit
  }))

  const handsets = (
    search.trim()
      ? (db
          .prepare(
            `SELECT * FROM handset_units
              WHERE status = 'in_stock' AND (model LIKE ? OR imei1 LIKE ? OR imei2 LIKE ? OR variant LIKE ?)
              ORDER BY model LIMIT 50`
          )
          .all(q, q, q, q) as unknown as {
          id: number
          model: string
          imei1: string
          variant: string | null
          colour: string | null
          cost: number
          sale_price: number
          pta_approved: number
        }[])
      : (db
          .prepare("SELECT * FROM handset_units WHERE status = 'in_stock' ORDER BY id DESC LIMIT 20")
          .all() as unknown as {
          id: number
          model: string
          imei1: string
          variant: string | null
          colour: string | null
          cost: number
          sale_price: number
          pta_approved: number
        }[])
  ).map<Sellable>((h) => ({
    kind: 'handset',
    id: h.id,
    name: h.model + (h.variant ? ` ${h.variant}` : ''),
    // The IMEI tail and PTA status are what tell two identical models apart.
    subtitle: `…${h.imei1.slice(-6)}${h.pta_approved ? '' : ' · Non-PTA'}${h.colour ? ` · ${h.colour}` : ''}`,
    sale_price: h.sale_price,
    // A phone's floor is what it cost; below that needs the owner's PIN.
    min_sale_price: h.cost,
    cost: h.cost,
    qty: 1,
    unit: 'set'
  }))

  return [...handsets, ...items]
}

/** Exact IMEI hit, for when the scanner reads the box label. */
export function findHandsetByImei(imei: string): Sellable | null {
  const h = getDb()
    .prepare("SELECT * FROM handset_units WHERE status = 'in_stock' AND (imei1 = ? OR imei2 = ?)")
    .get(imei.trim(), imei.trim()) as unknown as
    | { id: number; model: string; imei1: string; variant: string | null; colour: string | null; cost: number; sale_price: number; pta_approved: number }
    | undefined
  if (!h) return null
  return {
    kind: 'handset',
    id: h.id,
    name: h.model + (h.variant ? ` ${h.variant}` : ''),
    subtitle: `…${h.imei1.slice(-6)}${h.pta_approved ? '' : ' · Non-PTA'}`,
    sale_price: h.sale_price,
    min_sale_price: h.cost,
    cost: h.cost,
    qty: 1,
    unit: 'set'
  }
}

export interface InventoryValue {
  items: number
  units: number
  /** What the stock on the shelf cost, at moving-average cost. */
  cost_value: number
  /** What it would fetch at the current sale price. */
  retail_value: number
  potential_profit: number
  out_of_stock: number
}

/**
 * Totals across every active product, not just the page on screen — a stock
 * valuation that only counted the first 200 rows would be worse than none.
 */
export function inventoryValue(): InventoryValue {
  return getDb()
    .prepare(
      `SELECT
         COUNT(*) AS items,
         COALESCE(SUM(MAX(qty, 0)), 0) AS units,
         COALESCE(SUM(MAX(qty, 0) * avg_cost), 0) AS cost_value,
         COALESCE(SUM(MAX(qty, 0) * sale_price), 0) AS retail_value,
         COALESCE(SUM(MAX(qty, 0) * (sale_price - avg_cost)), 0) AS potential_profit,
         COALESCE(SUM(CASE WHEN qty <= 0 THEN 1 ELSE 0 END), 0) AS out_of_stock
       FROM products
      WHERE active = 1 AND type = 'stocked'`
    )
    .get() as unknown as InventoryValue
}

export function listCategories(): { id: number; name: string }[] {
  return getDb().prepare('SELECT id, name FROM categories ORDER BY sort_order, name').all() as unknown as {
    id: number
    name: string
  }[]
}

/**
 * Gives an internal code to any product that has none. Runs at startup so
 * products added before codes were automatic are not left unscannable.
 */
export function backfillInternalCodes(): number {
  const db = getDb()
  const missing = db
    .prepare('SELECT id FROM products WHERE NOT EXISTS (SELECT 1 FROM product_barcodes b WHERE b.product_id = products.id)')
    .all() as unknown as { id: number }[]
  if (missing.length === 0) return 0
  tx(() => {
    for (const p of missing) {
      db.prepare('INSERT INTO product_barcodes (product_id, barcode, is_primary) VALUES (?, ?, 1)').run(
        p.id,
        nextInternalCode()
      )
    }
  })
  console.log(`[catalog] generated codes for ${missing.length} product(s)`)
  return missing.length
}

export function createCategory(name: string): number {
  const clean = name.trim()
  if (!clean) throw new Error('Category ka naam likhein')
  const db = getDb()
  const existing = db.prepare('SELECT id FROM categories WHERE lower(name) = lower(?)').get(clean) as unknown as
    | { id: number }
    | undefined
  if (existing) return existing.id
  const max = (db.prepare('SELECT COALESCE(MAX(sort_order),0) AS m FROM categories').get() as unknown as { m: number }).m
  const info = db.prepare('INSERT INTO categories (name, sort_order) VALUES (?, ?)').run(clean, max + 1)
  return Number(info.lastInsertRowid)
}

export function renameCategory(id: number, name: string): void {
  const clean = name.trim()
  if (!clean) throw new Error('Category ka naam likhein')
  getDb().prepare('UPDATE categories SET name = ? WHERE id = ?').run(clean, id)
}

/**
 * Refuses while products still point at the category. Silently orphaning them
 * would leave stock in a category nobody can find again.
 */
export function deleteCategory(id: number): void {
  const db = getDb()
  const used = (db.prepare('SELECT COUNT(*) AS n FROM products WHERE category_id = ?').get(id) as unknown as {
    n: number
  }).n
  if (used > 0) throw new Error(`Is category mein ${used} cheezein hain — pehle unko doosri category mein daalein`)
  db.prepare('DELETE FROM categories WHERE id = ?').run(id)
}

export interface ProductInput {
  id?: number
  name: string
  alt_name?: string | null
  category_id?: number | null
  unit?: string
  purchase_price: number
  sale_price: number
  min_sale_price: number
  low_stock_at?: number
  /** Opening quantity, only honoured when creating. */
  qty?: number
  barcodes?: string[]
}

/**
 * Internal codes for products that arrive with no barcode on the packet.
 *
 * The prefix 2 is the range reserved for in-store use, so a generated code can
 * never collide with a real manufacturer barcode.
 */
function nextInternalCode(): string {
  const db = getDb()
  db.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('internal_code_counter', '200000000')").run()
  const row = db.prepare("SELECT value FROM settings WHERE key = 'internal_code_counter'").get() as unknown as
    | { value: string }
    | undefined
  const next = Number(row?.value ?? 200000000) + 1
  db.prepare("UPDATE settings SET value = ? WHERE key = 'internal_code_counter'").run(String(next))
  return String(next)
}

export function saveProduct(input: ProductInput, userId: number): number {
  const db = getDb()
  return tx(() => {
    let id = input.id ?? 0
    if (id) {
      // A quantity typed into the edit form is an adjustment, not an
      // overwrite: the difference is written to stock_movements so the change
      // can be traced back later.
      if (input.qty !== undefined && input.qty !== null) {
        if (input.qty < 0) throw new Error('Stock cannot be negative')
        const current = (db.prepare('SELECT qty FROM products WHERE id = ?').get(id) as unknown as
          | { qty: number }
          | undefined)?.qty ?? 0
        const delta = input.qty - current
        if (delta !== 0) {
          db.prepare('UPDATE products SET qty = ? WHERE id = ?').run(input.qty, id)
          db.prepare(
            `INSERT INTO stock_movements (product_id, type, qty_delta, ref_type, reason, user_id, at)
             VALUES (?, 'adjust', ?, 'edit', ?, ?, ?)`
          ).run(id, delta, delta > 0 ? 'Stock increased by hand' : 'Stock reduced by hand', userId, new Date().toISOString())
        }
      }
      db.prepare(
        `UPDATE products SET name=?, alt_name=?, category_id=?, unit=?, purchase_price=?,
                             sale_price=?, min_sale_price=?, low_stock_at=?
          WHERE id=?`
      ).run(
        input.name,
        input.alt_name ?? null,
        input.category_id ?? null,
        input.unit ?? 'piece',
        input.purchase_price,
        input.sale_price,
        input.min_sale_price,
        input.low_stock_at ?? 0,
        id
      )
    } else {
      const qty = input.qty ?? 0
      const info = db
        .prepare(
          `INSERT INTO products
             (type, name, alt_name, category_id, unit, purchase_price, sale_price,
              min_sale_price, avg_cost, qty, low_stock_at, active, created_at)
           VALUES ('stocked', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
        )
        .run(
          input.name,
          input.alt_name ?? null,
          input.category_id ?? null,
          input.unit ?? 'piece',
          input.purchase_price,
          input.sale_price,
          input.min_sale_price,
          // Opening stock is valued at its purchase price; later purchases
          // move the average from there.
          input.purchase_price,
          qty,
          input.low_stock_at ?? 0,
          new Date().toISOString()
        )
      id = Number(info.lastInsertRowid)
      if (qty > 0) {
        db.prepare(
          `INSERT INTO stock_movements (product_id, type, qty_delta, ref_type, reason, user_id, at)
           VALUES (?, 'stocktake', ?, 'opening', 'Opening stock', ?, ?)`
        ).run(id, qty, userId, new Date().toISOString())
      }
    }

    if (input.barcodes) {
      db.prepare('DELETE FROM product_barcodes WHERE product_id = ?').run(id)
      for (const [i, code] of input.barcodes.filter((c) => c.trim()).entries()) {
        db.prepare('INSERT OR IGNORE INTO product_barcodes (product_id, barcode, is_primary) VALUES (?, ?, ?)').run(
          id,
          code.trim(),
          i === 0 ? 1 : 0
        )
      }
    }

    // Every product ends up with a code, always. If the packet had no barcode
    // to scan, one is generated here — the shop prints it, sticks it on, and
    // from then on that product scans like any other.
    const has = db.prepare('SELECT COUNT(*) AS n FROM product_barcodes WHERE product_id = ?').get(id) as unknown as {
      n: number
    }
    if (has.n === 0) {
      db.prepare('INSERT INTO product_barcodes (product_id, barcode, is_primary) VALUES (?, ?, 1)').run(
        id,
        nextInternalCode()
      )
    }
    return id
  })
}

/**
 * Stock in. Recalculates the moving average, because profit is measured against
 * the average cost of what is on the shelf, not the last price paid.
 */
export function receiveStock(
  lines: { product_id: number; qty: number; cost: number }[],
  userId: number,
  supplierId?: number | null
): number {
  const db = getDb()
  return tx(() => {
    const now = new Date().toISOString()
    const total = lines.reduce((s, l) => s + l.qty * l.cost, 0)
    const purchase = db
      .prepare('INSERT INTO purchases (supplier_id, total, user_id, at) VALUES (?, ?, ?, ?)')
      .run(supplierId ?? null, total, userId, now)
    const purchaseId = Number(purchase.lastInsertRowid)

    for (const l of lines) {
      const p = db.prepare('SELECT qty, avg_cost FROM products WHERE id = ?').get(l.product_id) as unknown as
        | { qty: number; avg_cost: number }
        | undefined
      if (!p) throw new Error(`Product ${l.product_id} not found`)

      const onHand = Math.max(p.qty, 0)
      const newQty = p.qty + l.qty
      const newAvg =
        onHand + l.qty > 0
          ? Math.round((onHand * p.avg_cost + l.qty * l.cost) / (onHand + l.qty))
          : l.cost

      db.prepare('UPDATE products SET qty = ?, avg_cost = ?, purchase_price = ? WHERE id = ?').run(
        newQty,
        newAvg,
        l.cost,
        l.product_id
      )
      db.prepare('INSERT INTO purchase_items (purchase_id, product_id, qty, cost) VALUES (?, ?, ?, ?)').run(
        purchaseId,
        l.product_id,
        l.qty,
        l.cost
      )
      db.prepare(
        `INSERT INTO stock_movements (product_id, type, qty_delta, ref_type, ref_id, user_id, at)
         VALUES (?, 'purchase', ?, 'purchase', ?, ?, ?)`
      ).run(l.product_id, l.qty, purchaseId, userId, now)
    }
    return purchaseId
  })
}
