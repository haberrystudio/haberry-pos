import { getDb, tx } from '../db'
import { currentDay } from './daybook'
import { getSetting } from './settings'

export interface Employee {
  id: number
  name: string
  cnic: string | null
  phone: string | null
  designation: string | null
  salary_type: 'monthly' | 'daily'
  salary_amount: number
  pay_method: string
  active: number
  outstanding_advance?: number
}

export function listEmployees(includeInactive = false): Employee[] {
  return getDb()
    .prepare(
      `SELECT e.*,
              (SELECT COALESCE(SUM(outstanding),0) FROM employee_advances a WHERE a.employee_id = e.id) AS outstanding_advance
         FROM employees e ${includeInactive ? '' : 'WHERE e.active = 1'} ORDER BY e.active DESC, e.name`
    )
    .all() as unknown as Employee[]
}

export function saveEmployee(p: {
  id?: number
  name: string
  cnic?: string | null
  phone?: string | null
  designation?: string | null
  salary_type?: 'monthly' | 'daily'
  salary_amount: number
}): number {
  const db = getDb()
  if (!p.name.trim()) throw new Error('Naam likhein')
  if (p.id) {
    db.prepare('UPDATE employees SET name=?, cnic=?, phone=?, designation=?, salary_type=?, salary_amount=? WHERE id=?')
      .run(p.name.trim(), p.cnic ?? null, p.phone ?? null, p.designation ?? null, p.salary_type ?? 'monthly', p.salary_amount, p.id)
    return p.id
  }
  const info = db
    .prepare(
      `INSERT INTO employees (name, cnic, phone, designation, join_date, salary_type, salary_amount, pay_method, active, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'cash', 1, ?)`
    )
    .run(
      p.name.trim(),
      p.cnic ?? null,
      p.phone ?? null,
      p.designation ?? null,
      new Date().toISOString().slice(0, 10),
      p.salary_type ?? 'monthly',
      p.salary_amount,
      new Date().toISOString()
    )
  return Number(info.lastInsertRowid)
}

/** Suspends an employee. Their history and any unpaid advance stay intact. */
export function deactivateEmployee(id: number): void {
  getDb().prepare('UPDATE employees SET active = 0 WHERE id = ?').run(id)
}

export function reactivateEmployee(id: number): void {
  getDb().prepare('UPDATE employees SET active = 1 WHERE id = ?').run(id)
}

/**
 * Permanent delete, only for a record with nothing attached. Once someone has
 * been paid or taken an advance, deleting them would silently rewrite past
 * months, so that case is refused.
 */
export function deleteEmployee(id: number): void {
  const db = getDb()
  const used = (db
    .prepare(
      `SELECT (SELECT COUNT(*) FROM payroll_lines WHERE employee_id = ?1) +
              (SELECT COUNT(*) FROM employee_advances WHERE employee_id = ?1) AS n`
    )
    .get(id) as unknown as { n: number }).n
  if (used > 0) {
    throw new Error('This employee has payroll or advance history, so they cannot be deleted. Suspend them instead.')
  }
  db.prepare('DELETE FROM employee_ledger WHERE employee_id = ?').run(id)
  db.prepare('DELETE FROM employees WHERE id = ?').run(id)
}

export function listAdvances(): {
  id: number
  employee_id: number
  employee_name: string
  amount: number
  kind: string
  months: number
  per_month_amount: number
  outstanding: number
  taken_at: string
  note: string | null
}[] {
  return getDb()
    .prepare(
      `SELECT a.*, e.name AS employee_name FROM employee_advances a
         JOIN employees e ON e.id = a.employee_id
        ORDER BY a.outstanding > 0 DESC, a.id DESC LIMIT 200`
    )
    .all() as unknown as {
    id: number
    employee_id: number
    employee_name: string
    amount: number
    kind: string
    months: number
    per_month_amount: number
    outstanding: number
    taken_at: string
    note: string | null
  }[]
}

export function markAttendance(employeeId: number, date: string, status: string): void {
  getDb()
    .prepare(
      `INSERT INTO attendance (employee_id, date, status) VALUES (?, ?, ?)
       ON CONFLICT(employee_id, date) DO UPDATE SET status = excluded.status`
    )
    .run(employeeId, date, status)
}

export function monthAttendance(employeeId: number, month: string): { date: string; status: string }[] {
  return getDb()
    .prepare("SELECT date, status FROM attendance WHERE employee_id = ? AND date LIKE ? ORDER BY date")
    .all(employeeId, `${month}%`) as unknown as { date: string; status: string }[]
}

/**
 * Paying an advance takes cash out of the drawer now, so it posts as a cash
 * movement as well as an entry on the employee's ledger. The payroll run then
 * picks up what is due on its own — nobody has to remember.
 */
export function giveAdvance(
  p: { employee_id: number; amount: number; kind: 'onetime' | 'loan'; months?: number; account_id: number; note?: string },
  userId: number
): number {
  const db = getDb()
  if (p.amount <= 0) throw new Error('Amount likhein')
  const months = p.kind === 'loan' ? Math.max(1, p.months ?? 1) : 1
  return tx(() => {
    const day = currentDay(userId)
    const perMonth = Math.ceil(p.amount / months)
    const info = db
      .prepare(
        `INSERT INTO employee_advances (employee_id, amount, kind, months, per_month_amount, outstanding, note, account_id, user_id, taken_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(p.employee_id, p.amount, p.kind, months, perMonth, p.amount, p.note ?? null, p.account_id, userId, new Date().toISOString())
    const advanceId = Number(info.lastInsertRowid)

    db.prepare(
      "INSERT INTO employee_ledger (employee_id, direction, amount, ref_type, ref_id, note, at) VALUES (?, 'out', ?, 'advance', ?, ?, ?)"
    ).run(p.employee_id, p.amount, advanceId, p.note ?? null, new Date().toISOString())

    db.prepare('UPDATE accounts SET current_balance = current_balance - ? WHERE id = ?').run(p.amount, p.account_id)

    const emp = db.prepare('SELECT name FROM employees WHERE id = ?').get(p.employee_id) as unknown as
      | { name: string }
      | undefined
    const cat = db.prepare("SELECT id FROM expense_categories WHERE name = 'Staff Peshgi'").get() as unknown as
      | { id: number }
      | undefined
    db.prepare(
      `INSERT INTO expenses (category_id, amount, payee, note, account_id, day_id, user_id, at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      cat?.id ?? null,
      p.amount,
      emp?.name ?? null,
      p.note ?? 'Peshgi',
      p.account_id,
      day.id,
      userId,
      new Date().toISOString()
    )
    return advanceId
  })
}

export interface PayrollLine {
  employee_id: number
  name: string
  gross: number
  full_days: number
  days_worked: number
  per_day: number
  absent_days: number
  absent_deduction: number
  advance_deduction: number
  advance_outstanding: number
  net: number
  carried_forward: number
}

/**
 * Works out the month without writing anything, so the owner can review it.
 *
 * Days worked are supplied at payout rather than tracked daily — a shop this
 * size does not keep an attendance register, and asking it to would mean the
 * numbers are wrong by the end of the first week. Anyone not listed is assumed
 * to have worked the full month.
 */
export function previewPayroll(month: string, days: Record<number, number> = {}): PayrollLine[] {
  const db = getDb()
  const divisor = Number(getSetting('absent_deduction_divisor') ?? '30')
  const employees = listEmployees()

  return employees.map((e) => {
    const worked = Math.max(0, Math.min(days[e.id] ?? divisor, divisor))
    const absent = divisor - worked

    const gross = e.salary_amount
    const perDay = Math.round(gross / divisor)
    const absent_deduction = perDay * absent

    const advances = db
      .prepare('SELECT * FROM employee_advances WHERE employee_id = ? AND outstanding > 0 ORDER BY id')
      .all(e.id) as unknown as { id: number; outstanding: number; per_month_amount: number }[]
    const advanceDue = advances.reduce((s, a) => s + Math.min(a.per_month_amount, a.outstanding), 0)

    const beforeAdvance = Math.max(gross - absent_deduction, 0)
    // Net can never go below zero; the rest follows the employee into next month.
    const advance_deduction = Math.min(advanceDue, beforeAdvance)
    const carried_forward = advanceDue - advance_deduction

    return {
      employee_id: e.id,
      name: e.name,
      gross,
      full_days: divisor,
      days_worked: worked,
      per_day: perDay,
      absent_days: absent,
      absent_deduction,
      advance_deduction,
      advance_outstanding: advances.reduce((s, a) => s + a.outstanding, 0),
      net: beforeAdvance - advance_deduction,
      carried_forward
    }
  })
}

export function runPayroll(
  month: string,
  accountId: number,
  userId: number,
  days: Record<number, number> = {}
): number {
  const db = getDb()
  return tx(() => {
    const existing = db.prepare('SELECT id, status FROM payroll_runs WHERE month = ?').get(month) as unknown as
      | { id: number; status: string }
      | undefined
    if (existing?.status === 'paid') throw new Error('Is maheene ki tankhwah pehle di ja chuki hai')

    const lines = previewPayroll(month, days)
    const totalNet = lines.reduce((s, l) => s + l.net, 0)
    const day = currentDay(userId)
    const now = new Date().toISOString()

    const runId = existing
      ? existing.id
      : Number(
          db
            .prepare("INSERT INTO payroll_runs (month, status, total_net, run_at, user_id) VALUES (?, 'draft', ?, ?, ?)")
            .run(month, totalNet, now, userId).lastInsertRowid
        )

    for (const l of lines) {
      db.prepare(
        `INSERT INTO payroll_lines (run_id, employee_id, gross, absent_deduction, advance_deduction, net, carried_forward, account_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(run_id, employee_id) DO UPDATE SET
           gross=excluded.gross, absent_deduction=excluded.absent_deduction,
           advance_deduction=excluded.advance_deduction, net=excluded.net,
           carried_forward=excluded.carried_forward, account_id=excluded.account_id`
      ).run(runId, l.employee_id, l.gross, l.absent_deduction, l.advance_deduction, l.net, l.carried_forward, accountId)

      // Clear the advances this salary paid down, oldest first.
      let left = l.advance_deduction
      const advances = db
        .prepare('SELECT id, outstanding FROM employee_advances WHERE employee_id = ? AND outstanding > 0 ORDER BY id')
        .all(l.employee_id) as unknown as { id: number; outstanding: number }[]
      for (const a of advances) {
        if (left <= 0) break
        const cut = Math.min(a.outstanding, left)
        db.prepare('UPDATE employee_advances SET outstanding = outstanding - ? WHERE id = ?').run(cut, a.id)
        left -= cut
      }

      db.prepare(
        "INSERT INTO employee_ledger (employee_id, direction, amount, ref_type, ref_id, note, at) VALUES (?, 'in', ?, 'salary', ?, ?, ?)"
      ).run(l.employee_id, l.net, runId, `${month} tankhwah`, now)

      if (l.net > 0) {
        db.prepare('UPDATE accounts SET current_balance = current_balance - ? WHERE id = ?').run(l.net, accountId)
        db.prepare(
          `INSERT INTO cash_movements (day_id, account_id, direction, amount, category, ref_type, ref_id, note, user_id, at)
           VALUES (?, ?, 'out', ?, 'salary', 'payroll', ?, ?, ?, ?)`
        ).run(day.id, accountId, l.net, runId, `${l.name} tankhwah`, userId, now)
      }
    }

    db.prepare("UPDATE payroll_runs SET status = 'paid', total_net = ? WHERE id = ?").run(totalNet, runId)
    return runId
  })
}

export function employeeLedger(employeeId: number): unknown[] {
  return getDb().prepare('SELECT * FROM employee_ledger WHERE employee_id = ? ORDER BY id DESC LIMIT 100').all(employeeId)
}
