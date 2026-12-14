import { getDb, tx } from '../db'
import { createUser } from './auth'
import { saveBusiness } from './business'
import { createAccount, type NewAccount } from './accounts'

export function isFirstRun(): boolean {
  const row = getDb().prepare('SELECT COUNT(*) AS n FROM business').get() as unknown as { n: number }
  return row.n === 0
}

export interface SetupPayload {
  business: { name: string; address?: string; phone1?: string; phone2?: string; receipt_footer?: string }
  admin: { name: string; pin: string }
  accounts: NewAccount[]
}

/**
 * First-run setup. Business profile, the admin user, and the opening balance of
 * every account are written in one transaction — a half-finished setup would
 * leave the shop with accounts but no way to log in.
 */
export function completeSetup(p: SetupPayload): void {
  tx(() => {
    saveBusiness(p.business)
    createUser(p.admin.name, p.admin.pin, 1)
    for (const a of p.accounts) createAccount(a)
  })
}
