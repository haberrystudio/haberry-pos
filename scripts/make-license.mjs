/**
 * Issues a product key. Vendor tool — needs licensing/private.pem.
 *
 *   node scripts/make-license.mjs --shop "Al-Madina Mobile"
 *   node scripts/make-license.mjs --shop "Al-Madina" --machine A1B2-C3D4-E5F6-7788
 *   node scripts/make-license.mjs --shop "Al-Madina" --months 12
 *
 * Without --machine the key runs on any computer. With it, the key only works
 * on the machine whose ID the shop reads off their Activation screen.
 */
import { sign, createPrivateKey, randomUUID } from 'node:crypto'
import { readFileSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const PRIVATE = join(dirname(fileURLToPath(import.meta.url)), '..', 'licensing', 'private.pem')
if (!existsSync(PRIVATE)) {
  console.error('licensing/private.pem is missing. Run: node scripts/keygen.mjs')
  process.exit(1)
}

const args = process.argv.slice(2)
const arg = (name) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? args[i + 1] : undefined
}

const shop = arg('shop')
if (!shop) {
  console.error('Usage: node scripts/make-license.mjs --shop "Shop Name" [--machine ID] [--months N]')
  process.exit(1)
}

const months = Number(arg('months') ?? 0)
if (!Number.isSafeInteger(months) || months < 1 || months > 120 ||
    !/^[A-F0-9]{16}$/i.test((arg('machine') ?? '').replace(/-/g, ''))) {
  throw new Error('Provide --machine with 16 hex digits and --months 1 to 120')
}
const end = new Date()
const day = end.getUTCDate()
end.setUTCMonth(end.getUTCMonth() + months, 1)
end.setUTCDate(Math.min(day, new Date(Date.UTC(end.getUTCFullYear(),end.getUTCMonth()+1,0)).getUTCDate()))
const expires = end.toISOString()

const payload = {
  shop,
  machine: (arg('machine') ?? '').replace(/-/g, '').toUpperCase() || null,
  issued: new Date().toISOString().slice(0, 10),
  expires,
  id: randomUUID().slice(0, 8)
}

const bytes = Buffer.from(JSON.stringify(payload), 'utf8')
const signature = sign(null, bytes, createPrivateKey(readFileSync(PRIVATE)))
const key = `HBR1.${bytes.toString('base64url')}.${signature.toString('base64url')}`

console.log(`
Shop      ${payload.shop}
Machine   ${payload.machine ?? 'any computer'}
Expires   ${payload.expires ?? 'never'}
Licence   ${payload.id}

${key}
`)
