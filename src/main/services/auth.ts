import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { getDb } from '../db'

export interface SessionUser {
  id: number
  name: string
  role: string
  permissions: Record<string, boolean>
}

function hashPin(pin: string, salt: string): string {
  return scryptSync(pin, salt, 64).toString('hex')
}

export function createUser(name: string, pin: string, roleId: number): number {
  const salt = randomBytes(16).toString('hex')
  const info = getDb()
    .prepare(
      `INSERT INTO users (name, pin_hash, pin_salt, role_id, active, created_at)
       VALUES (?, ?, ?, ?, 1, ?)`
    )
    .run(name, hashPin(pin, salt), salt, roleId, new Date().toISOString())
  return Number(info.lastInsertRowid)
}

export function listAllUsers(): { id: number; name: string; role: string; active: number }[] {
  return getDb()
    .prepare('SELECT u.id, u.name, r.name AS role, u.active FROM users u JOIN roles r ON r.id = u.role_id ORDER BY u.id')
    .all() as unknown as { id: number; name: string; role: string; active: number }[]
}

export function setUserActive(id: number, active: boolean): void {
  const db = getDb()
  if (!active) {
    // Never lock the shop out of its own software.
    const admins = (db
      .prepare("SELECT COUNT(*) AS n FROM users u JOIN roles r ON r.id = u.role_id WHERE r.name='admin' AND u.active=1 AND u.id != ?")
      .get(id) as unknown as { n: number }).n
    if (admins === 0) throw new Error('Kam se kam aik malik ka account chalu rehna zaroori hai')
  }
  db.prepare('UPDATE users SET active = ? WHERE id = ?').run(active ? 1 : 0, id)
}

/**
 * Permanent delete, allowed only when the account has no history. A user who
 * has rung up sales cannot be removed without orphaning those bills — that one
 * gets suspended instead, and the caller is told why.
 */
export function deleteUser(id: number): void {
  const db = getDb()
  const used = (db
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM invoices WHERE user_id = ?1) +
         (SELECT COUNT(*) FROM service_txns WHERE user_id = ?1) +
         (SELECT COUNT(*) FROM receivables WHERE given_by_user_id = ?1) +
         (SELECT COUNT(*) FROM expenses WHERE user_id = ?1) AS n`
    )
    .get(id) as unknown as { n: number }).n
  if (used > 0) {
    throw new Error('This user has recorded sales, so they cannot be deleted. Suspend the account instead.')
  }
  const admins = (db
    .prepare("SELECT COUNT(*) AS n FROM users u JOIN roles r ON r.id=u.role_id WHERE r.name='admin' AND u.active=1 AND u.id != ?")
    .get(id) as unknown as { n: number }).n
  if (admins === 0) throw new Error('At least one owner account must remain.')
  db.prepare('DELETE FROM users WHERE id = ?').run(id)
}

export function changePin(id: number, pin: string): void {
  if (!/^[0-9]{4}$/.test(pin)) throw new Error('PIN 4 number ka hona chahiye')
  const salt = randomBytes(16).toString('hex')
  getDb().prepare('UPDATE users SET pin_hash = ?, pin_salt = ? WHERE id = ?').run(hashPin(pin, salt), salt, id)
}

export function listUsers(): { id: number; name: string; role: string }[] {
  return getDb()
    .prepare(
      `SELECT u.id, u.name, r.name AS role
         FROM users u JOIN roles r ON r.id = u.role_id
        WHERE u.active = 1
        ORDER BY u.id`
    )
    .all() as unknown as { id: number; name: string; role: string }[]
}

export function verifyPin(userId: number, pin: string): SessionUser | null {
  const row = getDb()
    .prepare(
      `SELECT u.id, u.name, u.pin_hash, u.pin_salt, r.name AS role, r.permissions
         FROM users u JOIN roles r ON r.id = u.role_id
        WHERE u.id = ? AND u.active = 1`
    )
    .get(userId) as
    | { id: number; name: string; pin_hash: string; pin_salt: string; role: string; permissions: string }
    | undefined
  if (!row) return null

  const attempt = Buffer.from(hashPin(pin, row.pin_salt), 'hex')
  const stored = Buffer.from(row.pin_hash, 'hex')
  if (attempt.length !== stored.length || !timingSafeEqual(attempt, stored)) return null

  return { id: row.id, name: row.name, role: row.role, permissions: JSON.parse(row.permissions) }
}

/**
 * Verifies a PIN against any active admin. Used when a cashier prices a line
 * below its floor — the owner walks over and types their PIN, rather than the
 * cashier having to log out and back in.
 */
export function verifyAdminPin(pin: string): boolean {
  const admins = getDb()
    .prepare(`SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id WHERE u.active = 1 AND r.name = 'admin'`)
    .all() as unknown as { id: number }[]
  return admins.some((a) => verifyPin(a.id, pin) !== null)
}

/** Whether a user holds a named permission. Admin holds all of them. */
export function can(userId: number, permission: string): boolean {
  const row = getDb()
    .prepare('SELECT r.permissions FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ? AND u.active = 1')
    .get(userId) as unknown as { permissions: string } | undefined
  if (!row) return false
  const perms = JSON.parse(row.permissions) as Record<string, boolean>
  return perms.all === true || perms[permission] === true
}

/** Throws unless the user may change what the shop owns. */
export function assertCanManageInventory(userId: number): void {
  if (!can(userId, 'manage_products')) {
    throw new Error('Only the owner can change stock, items, categories or handsets.')
  }
}
