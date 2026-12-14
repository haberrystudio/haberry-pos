import { getDb } from '../db'

export interface Business {
  name: string
  logo_path: string | null
  address: string | null
  phone1: string | null
  phone2: string | null
  receipt_footer: string | null
  currency: string
}

export function getBusiness(): Business | null {
  return (getDb().prepare('SELECT * FROM business WHERE id = 1').get() as unknown as Business | undefined) ?? null
}

export function saveBusiness(b: Partial<Business> & { name: string }): void {
  getDb()
    .prepare(
      `INSERT INTO business (id, name, logo_path, address, phone1, phone2, receipt_footer, currency, created_at)
       VALUES (1, @name, @logo_path, @address, @phone1, @phone2, @receipt_footer, @currency, @created_at)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name, logo_path = excluded.logo_path, address = excluded.address,
         phone1 = excluded.phone1, phone2 = excluded.phone2,
         receipt_footer = excluded.receipt_footer, currency = excluded.currency`
    )
    .run({
      name: b.name,
      logo_path: b.logo_path ?? null,
      address: b.address ?? null,
      phone1: b.phone1 ?? null,
      phone2: b.phone2 ?? null,
      receipt_footer: b.receipt_footer ?? null,
      currency: b.currency ?? 'INR',
      created_at: new Date().toISOString()
    })
}
