/**
 * Generates the vendor signing keypair. Run once, keep the private key safe and
 * out of the repository — anyone holding it can mint licences for your software.
 *
 *   node scripts/keygen.mjs
 */
import { generateKeyPairSync } from 'node:crypto'
import { mkdirSync, writeFileSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'licensing')
const PRIVATE = join(DIR, 'private.pem')

mkdirSync(DIR, { recursive: true })
if (existsSync(PRIVATE)) {
  console.error('A private key already exists. Delete it deliberately if you truly want a new one —')
  console.error('every licence issued with the old key stops validating the moment you replace it.')
  process.exit(1)
}

const { publicKey, privateKey } = generateKeyPairSync('ed25519')
writeFileSync(PRIVATE, privateKey.export({ type: 'pkcs8', format: 'pem' }))
const pub = publicKey.export({ type: 'spki', format: 'der' }).toString('base64')

console.log(`Private key written to licensing/private.pem  (keep this secret)

Paste this into src/main/services/license.ts as PUBLIC_KEY_B64:

${pub}
`)
