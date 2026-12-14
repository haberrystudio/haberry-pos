import { getDb, tx } from '../db'
import { currentDay } from './daybook'

export interface ExpenseCategory {
  id: number
  name: string
  is_owner_withdrawal: number
}

export function listExpenseCategories(): ExpenseCategory[] {
  return getDb()
    .prepare('SELECT * FROM expense_categories ORDER BY sort_order, name')
    .all() as unknown as ExpenseCategory[]
}

export function createExpenseCategory(name: string, isOwnerWithdrawal = false): number {
  const clean = name.trim()
  if (!clean) throw new Error('Naam likhein')
  const db = getDb()
  const max = (db.prepare('SELECT COALESCE(MAX(sort_order),0) AS m FROM expense_categories').get() as unknown as {
    m: number
  }).m
  const info = db
    .prepare('INSERT INTO expense_categories (name, is_owner_withdrawal, sort_order) VALUES (?, ?, ?)')
    .run(clean, isOwnerWithdrawal ? 1 : 0, max + 1)
  return Number(info.lastInsertRowid)
}

export interface ExpenseInput {
  category_id: number | null
  amount: number
  account_id: number
  payee?: string | null
  note?: string | null
}

export function recordExpense(input: ExpenseInput, userId: number): number {
  const db = getDb()
  if (input.amount <= 0) throw new Error('Amount likhein')
  return tx(() => {
    const day = currentDay(userId)
    const info = db
      .prepare(
        `INSERT INTO expenses (category_id, amount, payee, note, account_id, day_id, user_id, at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        input.category_id,
        input.amount,
        input.payee ?? null,
        input.note ?? null,
        input.account_id,
        day.id,
        userId,
        new Date().toISOString()
      )
    db.prepare('UPDATE accounts SET current_balance = current_balance - ? WHERE id = ?').run(
      input.amount,
      input.account_id
    )
    return Number(info.lastInsertRowid)
  })
}

export interface ExpenseRow {
  id: number
  amount: number
  payee: string | null
  note: string | null
  category_name: string | null
  account_name: string
  at: string
}

export function listExpenses(limit = 50): ExpenseRow[] {
  return getDb()
    .prepare(
      `SELECT e.id, e.amount, e.payee, e.note, c.name AS category_name, a.name AS account_name, e.at
         FROM expenses e
         LEFT JOIN expense_categories c ON c.id = e.category_id
         JOIN accounts a ON a.id = e.account_id
        ORDER BY e.id DESC LIMIT ?`
    )
    .all(limit) as unknown as ExpenseRow[]
}

/** Today's spend, split so the owner's own withdrawals are never counted as costs. */
export function todayExpenseSummary(): { expenses: number; withdrawals: number } {
  const db = getDb()
  const row = db
    .prepare(
      `SELECT
         COALESCE(SUM(CASE WHEN COALESCE(c.is_owner_withdrawal,0) = 0 THEN e.amount ELSE 0 END),0) AS expenses,
         COALESCE(SUM(CASE WHEN c.is_owner_withdrawal = 1 THEN e.amount ELSE 0 END),0) AS withdrawals
       FROM expenses e
       LEFT JOIN expense_categories c ON c.id = e.category_id
      WHERE date(e.at,'localtime') = date('now','localtime')`
    )
    .get() as unknown as { expenses: number; withdrawals: number }
  return row
}
