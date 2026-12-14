import { app } from 'electron'
import { createHash, createPublicKey, verify as verifySignature } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { hostname, platform, arch, cpus, totalmem } from 'node:os'

/**
 * Offline activation.
 *
 * Licences are signed by a private key held by the vendor and checked here
 * against the matching public key, so the shop never needs a connection and
 * this software never phones home. Being honest about what that buys: it stops
 * a licence being copied between shops and it stops casual sharing. It cannot
 * stop someone who edits the binary — nothing running on the customer's own
 * machine can.
 */
const PUBLIC_KEY_B64 = 'MCowBQYDK2VwAyEAug2POLz7D/s77BvQPsuVNh44RquXKELsB/5U7D16zOM='
const PREFIX = 'HBR1'
const TRIAL_DAYS = 14

export type LicenseState = 'trial' | 'licensed' | 'expired'

export interface LicenseStatus {
  state: LicenseState
  /** Days left on the trial; null once licensed. */
  daysLeft: number | null
  shop: string | null
  expires: string | null
  machineId: string
}

interface Payload {
  shop: string
  /** Machine this licence is tied to. Null means it runs anywhere. */
  machine: string | null
  issued: string
  /** ISO date, or null for a perpetual licence. */
  expires: string | null
  id: string
}

/**
 * A stable fingerprint for this computer. Deliberately built from things that
 * do not change on a reinstall but do change on a different machine — no MAC
 * address, because those move with a USB dongle and lock people out of their
 * own software.
 */
export function machineId(): string {
  const cpu = cpus()[0]?.model ?? 'cpu'
  const raw = [hostname(), platform(), arch(), cpu, String(Math.round(totalmem() / 1e9))].join('|')
  return createHash('sha256').update(raw).digest('hex').slice(0, 16).toUpperCase()
}

/** Grouped for reading aloud down a phone line. */
export function machineIdDisplay(): string {
  return (machineId().match(/.{1,4}/g) ?? []).join('-')
}

function storePath(): string {
  const dir = app.getPath('userData')
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  return join(dir, 'license.json')
}

interface Store {
  key?: string
  trialStartedAt?: string
}

function readStore(): Store {
  try {
    return JSON.parse(readFileSync(storePath(), 'utf8')) as Store
  } catch {
    return {}
  }
}

function writeStore(s: Store): void {
  writeFileSync(storePath(), JSON.stringify(s, null, 2))
}

/** Verifies the signature and the terms. Returns the payload, or a reason. */
export function inspect(key: string): { ok: true; payload: Payload } | { ok: false; reason: string } {
  const clean = key.replace(/\s+/g, '')
  const parts = clean.split('.')
  if (parts.length !== 3 || parts[0] !== PREFIX) return { ok: false, reason: 'That does not look like a product key.' }

  let payload: Payload
  let payloadBytes: Buffer
  try {
    payloadBytes = Buffer.from(parts[1], 'base64url')
    payload = JSON.parse(payloadBytes.toString('utf8')) as Payload
  } catch {
    return { ok: false, reason: 'This product key is damaged. Check it was copied in full.' }
  }

  try {
    const pub = createPublicKey({ key: Buffer.from(PUBLIC_KEY_B64, 'base64'), format: 'der', type: 'spki' })
    const sig = Buffer.from(parts[2], 'base64url')
    if (!verifySignature(null, payloadBytes, pub, sig)) {
      return { ok: false, reason: 'This product key is not valid.' }
    }
  } catch {
    return { ok: false, reason: 'This product key could not be checked.' }
  }

  if (payload.machine !== machineId()) {
    return { ok: false, reason: 'This product key belongs to a different computer.' }
  }
  if (!payload.expires || !Number.isFinite(Date.parse(payload.expires)) ||
      Date.now() >= Date.parse(payload.expires) + 7 * 86400000) {
    return { ok: false, reason: `This licence expired on ${payload.expires}.` }
  }
  return { ok: true, payload }
}

export function activate(key: string): LicenseStatus {
  const result = inspect(key)
  if (!result.ok) throw new Error(result.reason)
  writeStore({ ...readStore(), key: key.replace(/\s+/g, '') })
  return status()
}

export function status(): LicenseStatus {
  const store = readStore()
  const id = machineId()

  if (store.key) {
    const result = inspect(store.key)
    if (result.ok) {
      return {
        state: 'licensed',
        daysLeft: null,
        shop: result.payload.shop,
        expires: result.payload.expires,
        machineId: id
      }
    }
    // A licence that has expired or been moved to another machine falls back to
    // the trial rules rather than locking the shop out mid-sale.
  }

  let started = store.trialStartedAt
  if (!started) {
    started = new Date().toISOString()
    writeStore({ ...store, trialStartedAt: started })
  }
  const days = Math.floor((Date.now() - new Date(started).getTime()) / 86_400_000)
  const left = TRIAL_DAYS - days
  return {
    state: left > 0 ? 'trial' : 'expired',
    daysLeft: Math.max(left, 0),
    shop: null,
    expires: null,
    machineId: id
  }
}

