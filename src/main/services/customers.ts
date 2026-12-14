import { getDb } from '../db'

export interface Customer {
  id: number
  name: string
  phone: string | null
  cnic: string | null
  balance: number
  rating: string
  credit_limit: number | null
}

export function listCustomers(search = ''): Customer[] {
  const db = getDb()
  if (!search.trim()) {
    return db.prepare('SELECT * FROM customers ORDER BY name LIMIT 100').all() as unknown as Customer[]
  }
  const q = `%${search.trim()}%`
  return db
    .prepare('SELECT * FROM customers WHERE name LIKE ? OR phone LIKE ? ORDER BY name LIMIT 100')
    .all(q, q) as unknown as Customer[]
}

export function getCustomer(id: number): Customer | null {
  return (getDb().prepare('SELECT * FROM customers WHERE id = ?').get(id) as unknown as Customer | undefined) ?? null
}

export function createCustomer(p: { name: string; phone?: string | null; cnic?: string | null }): number {
  const name = p.name.trim()
  if (!name) throw new Error('Naam likhein')
  const info = getDb()
    .prepare('INSERT INTO customers (name, phone, cnic, balance, rating, created_at) VALUES (?, ?, ?, 0, ?, ?)')
    .run(name, p.phone?.trim() || null, p.cnic?.trim() || null, 'ontime', new Date().toISOString())
  return Number(info.lastInsertRowid)
}

export function updateCustomer(id: number, p: { name: string; phone?: string | null; cnic?: string | null }): void {
  getDb()
    .prepare('UPDATE customers SET name = ?, phone = ?, cnic = ? WHERE id = ?')
    .run(p.name.trim(), p.phone?.trim() || null, p.cnic?.trim() || null, id)
}
