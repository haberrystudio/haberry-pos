import { getDb, tx } from '../db'
import { ensureDefaultFeeRulesFor } from './money'

export interface Account {
  id: number
  name: string
  kind: 'cash' | 'wallet' | 'bank'
  provider: string | null
  opening_balance: number
  opening_date: string
  current_balance: number
  is_default_cash: number
  active: number
  sort_order: number
}

export function listAccounts(includeInactive = false): Account[] {
  return getDb()
    .prepare(
      `SELECT * FROM accounts ${includeInactive ? '' : 'WHERE active = 1'} ORDER BY sort_order, id`
    )
    .all() as unknown as Account[]
}

export interface NewAccount {
  name: string
  kind: 'cash' | 'wallet' | 'bank'
  provider?: string | null
  /** Paisa. */
  opening_balance: number
  opening_date?: string
  is_default_cash?: boolean
}

export function createAccount(a: NewAccount): number {
  const db = getDb()
  const maxOrder =
    (db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM accounts').get() as unknown as { m: number }).m ?? 0

  return tx((): number => {
    if (a.is_default_cash) db.prepare('UPDATE accounts SET is_default_cash = 0').run()
    const info = db
      .prepare(
        `INSERT INTO accounts
           (name, kind, provider, opening_balance, opening_date, current_balance,
            is_default_cash, active, sort_order, created_at)
         VALUES (@name, @kind, @provider, @opening, @opening_date, @opening, @is_default, 1, @sort_order, @now)`
      )
      .run({
        name: a.name,
        kind: a.kind,
        provider: a.provider ?? null,
        opening: a.opening_balance,
        opening_date: a.opening_date ?? new Date().toISOString().slice(0, 10),
        is_default: a.is_default_cash ? 1 : 0,
        sort_order: maxOrder + 1,
        now: new Date().toISOString()
      })
    const id = Number(info.lastInsertRowid)
    // A wallet with no rate is a counter that charges nothing.
    if (a.kind === 'wallet') ensureDefaultFeeRulesFor(id)
    return id
  })
}

export function renameAccount(id: number, name: string): void {
  getDb().prepare('UPDATE accounts SET name = ? WHERE id = ?').run(name, id)
}

export function deactivateAccount(id: number): void {
  getDb().prepare('UPDATE accounts SET active = 0 WHERE id = ?').run(id)
}
