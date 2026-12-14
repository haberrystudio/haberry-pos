import { getDb, tx } from '../db'

export interface BusinessDay {
  id: number
  day: string
  status: 'open' | 'closed'
  opened_at: string
  closed_at: string | null
}

function today(): string {
  // Local date, not UTC. A sale at 1am belongs to the day the shop calls today.
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** The open day, opening one if none exists. */
export function currentDay(userId: number): BusinessDay {
  const db = getDb()
  const open = db.prepare("SELECT * FROM business_days WHERE status = 'open' ORDER BY id DESC LIMIT 1").get() as
    | unknown as BusinessDay | undefined
  if (open) return open

  const day = today()
  const existing = db.prepare('SELECT * FROM business_days WHERE day = ?').get(day) as unknown as
    | BusinessDay
    | undefined
  if (existing) return existing

  const info = db
    .prepare("INSERT INTO business_days (day, opened_by, opened_at, status) VALUES (?, ?, ?, 'open')")
    .run(day, userId, new Date().toISOString())
  return db.prepare('SELECT * FROM business_days WHERE id = ?').get(Number(info.lastInsertRowid)) as unknown as BusinessDay
}

export interface CloseLine {
  account_id: number
  name: string
  kind: string
  opening: number
  total_in: number
  total_out: number
  expected: number
}

/**
 * Builds the close sheet. `expected` is always computed as
 * opening + in − out; it is never stored as a figure someone typed.
 */
export function closeSheet(dayId: number): CloseLine[] {
  const db = getDb()
  const accounts = db.prepare('SELECT id, name, kind FROM accounts WHERE active = 1 ORDER BY sort_order, id').all() as
    | unknown as { id: number; name: string; kind: string }[]

  const day = db.prepare('SELECT day FROM business_days WHERE id = ?').get(dayId) as unknown as { day: string }

  return accounts.map((a) => {
    // Opening is what the previous close counted. Falling back to the account's
    // own opening balance covers the very first day.
    const prev = db
      .prepare(
        `SELECT l.counted FROM day_close_lines l
           JOIN business_days d ON d.id = l.day_id
          WHERE l.account_id = ? AND d.day < ? AND d.status = 'closed'
          ORDER BY d.day DESC LIMIT 1`
      )
      .get(a.id, day.day) as unknown as { counted: number } | undefined
    const opening =
      prev?.counted ??
      ((db.prepare('SELECT opening_balance FROM accounts WHERE id = ?').get(a.id) as unknown as {
        opening_balance: number
      }).opening_balance ?? 0)

    const sales = (db
      .prepare(
        `SELECT COALESCE(SUM(p.amount),0) AS n FROM invoice_payments p
           JOIN invoices i ON i.id = p.invoice_id
          WHERE p.account_id = ? AND i.status = 'final' AND date(i.at,'localtime') = ?`
      )
      .get(a.id, day.day) as unknown as { n: number }).n

    const svcIn = (db
      .prepare(
        `SELECT COALESCE(SUM(CASE WHEN account_id = ?1 THEN MAX(wallet_delta,0)
                                  WHEN cash_account_id = ?1 THEN MAX(cash_delta,0) ELSE 0 END),0) AS n
           FROM service_txns WHERE day_id = ?2`
      )
      .get(a.id, dayId) as unknown as { n: number }).n
    const svcOut = (db
      .prepare(
        `SELECT COALESCE(SUM(CASE WHEN account_id = ?1 THEN -MIN(wallet_delta,0)
                                  WHEN cash_account_id = ?1 THEN -MIN(cash_delta,0) ELSE 0 END),0) AS n
           FROM service_txns WHERE day_id = ?2`
      )
      .get(a.id, dayId) as unknown as { n: number }).n

    const movedIn = (db
      .prepare("SELECT COALESCE(SUM(amount),0) AS n FROM cash_movements WHERE day_id = ? AND account_id = ? AND direction = 'in'")
      .get(dayId, a.id) as unknown as { n: number }).n
    const movedOut = (db
      .prepare("SELECT COALESCE(SUM(amount),0) AS n FROM cash_movements WHERE day_id = ? AND account_id = ? AND direction = 'out'")
      .get(dayId, a.id) as unknown as { n: number }).n

    const trIn = (db
      .prepare('SELECT COALESCE(SUM(amount),0) AS n FROM account_transfers WHERE day_id = ? AND to_account_id = ?')
      .get(dayId, a.id) as unknown as { n: number }).n
    const trOut = (db
      .prepare('SELECT COALESCE(SUM(amount),0) AS n FROM account_transfers WHERE day_id = ? AND from_account_id = ?')
      .get(dayId, a.id) as unknown as { n: number }).n

    const expenses = (db
      .prepare('SELECT COALESCE(SUM(amount),0) AS n FROM expenses WHERE day_id = ? AND account_id = ?')
      .get(dayId, a.id) as unknown as { n: number }).n

    const total_in = sales + svcIn + movedIn + trIn
    const total_out = svcOut + movedOut + trOut + expenses

    return { account_id: a.id, name: a.name, kind: a.kind, opening, total_in, total_out, expected: opening + total_in - total_out }
  })
}

export interface CountedLine {
  account_id: number
  counted: number
  reason?: string | null
  denominations?: { note_value: number; count: number }[]
}

/**
 * Closes the day. The counted figure — not the expected one — becomes the next
 * day's opening balance, so the books always restart from what is physically
 * there and a discrepancy is recorded once instead of repeating forever.
 */
export function closeDay(dayId: number, counted: CountedLine[], userId: number, note?: string): void {
  const db = getDb()
  tx(() => {
    const sheet = closeSheet(dayId)
    for (const line of sheet) {
      const c = counted.find((x) => x.account_id === line.account_id)
      const countedValue = c?.counted ?? line.expected
      const variance = countedValue - line.expected
      if (variance !== 0 && !c?.reason?.trim()) {
        throw new Error(`${line.name}: farq hai, wajah likhna zaroori hai`)
      }

      const info = db
        .prepare(
          `INSERT INTO day_close_lines (day_id, account_id, opening, total_in, total_out, expected, counted, variance, reason)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(day_id, account_id) DO UPDATE SET
             opening=excluded.opening, total_in=excluded.total_in, total_out=excluded.total_out,
             expected=excluded.expected, counted=excluded.counted, variance=excluded.variance,
             reason=excluded.reason`
        )
        .run(dayId, line.account_id, line.opening, line.total_in, line.total_out, line.expected, countedValue, variance, c?.reason ?? null)

      const lineId = Number(info.lastInsertRowid)
      if (c?.denominations?.length) {
        db.prepare('DELETE FROM denominations WHERE day_close_line_id = ?').run(lineId)
        for (const d of c.denominations.filter((x) => x.count > 0)) {
          db.prepare('INSERT INTO denominations (day_close_line_id, note_value, count) VALUES (?, ?, ?)').run(
            lineId,
            d.note_value,
            d.count
          )
        }
      }

      // The account's running balance is realigned to the count, so tomorrow
      // starts from reality rather than from the system's opinion.
      db.prepare('UPDATE accounts SET current_balance = ? WHERE id = ?').run(countedValue, line.account_id)
    }

    db.prepare("UPDATE business_days SET status = 'closed', closed_by = ?, closed_at = ?, note = ? WHERE id = ?").run(
      userId,
      new Date().toISOString(),
      note ?? null,
      dayId
    )
  })
}

export function recordCashMovement(
  p: { account_id: number; direction: 'in' | 'out'; amount: number; category?: string; note?: string },
  userId: number
): void {
  const db = getDb()
  tx(() => {
    const day = currentDay(userId)
    db.prepare(
      `INSERT INTO cash_movements (day_id, account_id, direction, amount, category, note, user_id, at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(day.id, p.account_id, p.direction, p.amount, p.category ?? 'other', p.note ?? null, userId, new Date().toISOString())
    db.prepare('UPDATE accounts SET current_balance = current_balance + ? WHERE id = ?').run(
      p.direction === 'in' ? p.amount : -p.amount,
      p.account_id
    )
  })
}

export function transfer(
  p: { from_account_id: number; to_account_id: number; amount: number; reason?: string; note?: string },
  userId: number
): void {
  const db = getDb()
  if (p.from_account_id === p.to_account_id) throw new Error('Aik hi account mein transfer nahi ho sakta')
  tx(() => {
    const day = currentDay(userId)
    db.prepare(
      `INSERT INTO account_transfers (from_account_id, to_account_id, amount, reason, note, day_id, user_id, at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(p.from_account_id, p.to_account_id, p.amount, p.reason ?? 'internal', p.note ?? null, day.id, userId, new Date().toISOString())
    db.prepare('UPDATE accounts SET current_balance = current_balance - ? WHERE id = ?').run(p.amount, p.from_account_id)
    db.prepare('UPDATE accounts SET current_balance = current_balance + ? WHERE id = ?').run(p.amount, p.to_account_id)
  })
}
