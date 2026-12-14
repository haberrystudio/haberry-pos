import { getDb, tx } from '../db'
import { currentDay } from './daybook'

export type ServiceKind = 'cashout' | 'sendmoney' | 'billpay' | 'load'
export type FeeSettlement = 'wallet' | 'cash' | 'deducted'

export interface FeeRule {
  id: number
  account_id: number | null
  kind: ServiceKind
  from_amount: number
  to_amount: number | null
  fee_mode: 'per_thousand' | 'flat' | 'percent'
  rate: number
  rounding: 'exact' | 'block_up' | 'block_down'
  active: number
}

const RUPEE = 100
const THOUSAND = 1000 * RUPEE

/**
 * Works out the fee for an amount.
 *
 * `per_thousand` is the shape this shop actually uses — "das rupay hazaar ka" —
 * so it is a first-class mode rather than dozens of flat slab rows. On an
 * in-between amount the rounding rule decides: Rs 3,500 at Rs 10/thousand is
 * Rs 40 rounded up by block, Rs 35 exact, or Rs 30 rounded down.
 */
export function computeFee(accountId: number | null, kind: ServiceKind, amount: number): number {
  const db = getDb()
  const rule = db
    .prepare(
      `SELECT * FROM fee_rules
        WHERE active = 1 AND kind = ?
          AND (account_id IS ? OR account_id = ?)
          AND from_amount <= ?
          AND (to_amount IS NULL OR to_amount >= ?)
        ORDER BY account_id IS NULL, from_amount DESC LIMIT 1`
    )
    .get(kind, accountId, accountId, amount, amount) as unknown as FeeRule | undefined
  if (!rule) return 0

  switch (rule.fee_mode) {
    case 'flat':
      return rule.rate
    case 'percent':
      return Math.round((amount * rule.rate) / 10000) // rate is basis points
    case 'per_thousand': {
      const blocks =
        rule.rounding === 'exact'
          ? amount / THOUSAND
          : rule.rounding === 'block_up'
            ? Math.ceil(amount / THOUSAND)
            : Math.floor(amount / THOUSAND)
      return Math.round(blocks * rule.rate)
    }
    default:
      return 0
  }
}

export interface Legs {
  wallet_delta: number
  cash_delta: number
}

/**
 * The two account legs. The same Rs 10 fee moves different balances depending
 * on how it was taken, which is exactly what the day-close sheet has to get
 * right — so the legs are derived here once and then stored.
 */
export function computeLegs(kind: ServiceKind, principal: number, fee: number, settlement: FeeSettlement): Legs {
  if (kind === 'load') {
    // No wallet balance is tracked for load: that float belongs to the provider.
    return { wallet_delta: 0, cash_delta: principal + fee }
  }
  if (kind === 'cashout') {
    // Customer's money comes into the wallet; the shop hands out cash.
    if (settlement === 'wallet') return { wallet_delta: principal + fee, cash_delta: -principal }
    if (settlement === 'cash') return { wallet_delta: principal, cash_delta: -principal + fee }
    return { wallet_delta: principal, cash_delta: -(principal - fee) } // deducted
  }
  // sendmoney / billpay: the shop takes cash and sends from the wallet.
  if (settlement === 'cash') return { wallet_delta: -principal, cash_delta: principal + fee }
  return { wallet_delta: -(principal - fee), cash_delta: principal }
}

export interface ServiceInput {
  kind: ServiceKind
  account_id: number | null
  network_id?: number | null
  cash_account_id: number
  principal: number
  fee_charged: number
  fee_overridden?: boolean
  fee_settlement: FeeSettlement
  provider_cost?: number
  counterparty_name?: string | null
  counterparty_phone?: string | null
  cnic_last4?: string | null
  reference?: string | null
}

export function recordService(input: ServiceInput, userId: number): { id: number; legs: Legs; margin: number } {
  const db = getDb()
  if (input.principal <= 0) throw new Error('Amount likhein')

  return tx(() => {
    const day = currentDay(userId)
    const legs = computeLegs(input.kind, input.principal, input.fee_charged, input.fee_settlement)
    const margin = input.fee_charged - (input.provider_cost ?? 0)

    const info = db
      .prepare(
        `INSERT INTO service_txns
           (kind, account_id, network_id, cash_account_id, principal, fee_charged, fee_overridden,
            fee_settlement, provider_cost, margin, wallet_delta, cash_delta,
            counterparty_name, counterparty_phone, cnic_last4, reference, day_id, user_id, at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        input.kind,
        input.account_id,
        input.network_id ?? null,
        input.cash_account_id,
        input.principal,
        input.fee_charged,
        input.fee_overridden ? 1 : 0,
        input.fee_settlement,
        input.provider_cost ?? 0,
        margin,
        legs.wallet_delta,
        legs.cash_delta,
        input.counterparty_name ?? null,
        input.counterparty_phone ?? null,
        input.cnic_last4 ?? null,
        input.reference ?? null,
        day.id,
        userId,
        new Date().toISOString()
      )

    if (input.account_id && legs.wallet_delta !== 0) {
      db.prepare('UPDATE accounts SET current_balance = current_balance + ? WHERE id = ?').run(
        legs.wallet_delta,
        input.account_id
      )
    }
    if (legs.cash_delta !== 0) {
      db.prepare('UPDATE accounts SET current_balance = current_balance + ? WHERE id = ?').run(
        legs.cash_delta,
        input.cash_account_id
      )
    }

    return { id: Number(info.lastInsertRowid), legs, margin }
  })
}

export function listFeeRules(): FeeRule[] {
  return getDb()
    .prepare('SELECT * FROM fee_rules ORDER BY account_id, kind, from_amount')
    .all() as unknown as FeeRule[]
}

export function saveFeeRule(r: Partial<FeeRule> & { kind: ServiceKind }): number {
  const db = getDb()
  if (r.id) {
    db.prepare(
      `UPDATE fee_rules SET account_id=?, kind=?, from_amount=?, to_amount=?, fee_mode=?, rate=?, rounding=?, active=?
        WHERE id=?`
    ).run(
      r.account_id ?? null,
      r.kind,
      r.from_amount ?? 0,
      r.to_amount ?? null,
      r.fee_mode ?? 'per_thousand',
      r.rate ?? 0,
      r.rounding ?? 'block_up',
      r.active ?? 1,
      r.id
    )
    return r.id
  }
  const info = db
    .prepare(
      `INSERT INTO fee_rules (account_id, kind, from_amount, to_amount, fee_mode, rate, rounding, active)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1)`
    )
    .run(
      r.account_id ?? null,
      r.kind,
      r.from_amount ?? 0,
      r.to_amount ?? null,
      r.fee_mode ?? 'per_thousand',
      r.rate ?? 0,
      r.rounding ?? 'block_up'
    )
  return Number(info.lastInsertRowid)
}

export function deleteFeeRule(id: number): void {
  getDb().prepare('DELETE FROM fee_rules WHERE id = ?').run(id)
}

export function listNetworks(): { id: number; name: string }[] {
  return getDb()
    .prepare('SELECT id, name FROM load_networks WHERE active = 1 ORDER BY sort_order')
    .all() as unknown as { id: number; name: string }[]
}

/**
 * Gives every wallet account a starting rate of Rs 10 per thousand so the
 * counter works on day one. The admin edits these; they are a default, not a
 * decision made for the shop.
 */
export function ensureDefaultFeeRulesFor(accountId: number): void {
  const db = getDb()
  for (const kind of ['cashout', 'sendmoney'] as ServiceKind[]) {
    const has = (db
      .prepare('SELECT COUNT(*) AS n FROM fee_rules WHERE account_id = ? AND kind = ?')
      .get(accountId, kind) as unknown as { n: number }).n
    if (has === 0) {
      db.prepare(
        `INSERT INTO fee_rules (account_id, kind, from_amount, to_amount, fee_mode, rate, rounding, active)
         VALUES (?, ?, 0, NULL, 'per_thousand', ?, 'block_up', 1)`
      ).run(accountId, kind, 10 * RUPEE)
    }
  }
}

export function ensureDefaultFeeRules(): void {
  const db = getDb()
  const wallets = db.prepare("SELECT id FROM accounts WHERE kind = 'wallet' AND active = 1").all() as unknown as {
    id: number
  }[]
  for (const w of wallets) {
    for (const kind of ['cashout', 'sendmoney'] as ServiceKind[]) {
      const has = (db
        .prepare('SELECT COUNT(*) AS n FROM fee_rules WHERE account_id = ? AND kind = ?')
        .get(w.id, kind) as unknown as { n: number }).n
      if (has === 0) {
        db.prepare(
          `INSERT INTO fee_rules (account_id, kind, from_amount, to_amount, fee_mode, rate, rounding, active)
           VALUES (?, ?, 0, NULL, 'per_thousand', ?, 'block_up', 1)`
        ).run(w.id, kind, 10 * RUPEE)
      }
    }
  }
}

export function todayServiceSummary(): { count: number; margin: number } {
  return getDb()
    .prepare(
      `SELECT COUNT(*) AS count, COALESCE(SUM(margin),0) AS margin
         FROM service_txns WHERE date(at,'localtime') = date('now','localtime')`
    )
    .get() as unknown as { count: number; margin: number }
}
