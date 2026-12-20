// Holder sign-in. A wallet shows it holds $ARGYRO by signing a plain sign-in message (EIP-4361 text, personal_sign):
// no transaction, no gas, nothing approved. The server writes the message with a one-time nonce, checks the signature,
// reads the wallet's balance on Robinhood Chain and hands back a pass the page sends with each build. The balance is
// read again at build time, so a wallet that sold is back on the free tier within minutes.
// node holder.mjs   runs the self-check (a throwaway key signs, the check passes, replays and edits fail).
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { secp256k1 } from '@noble/curves/secp256k1.js'
import { keccak_256 } from '@noble/hashes/sha3.js'

export const TOKEN = '0x3e9e207fff188b97d630c1b72edbf460222dcd0f' // $ARGYRO on Robinhood Chain
export const HOLD_MIN = 1_000_000n * 10n ** 18n // 1,000,000 $ARGYRO (18 decimals)
const RPC = 'https://rpc.mainnet.chain.robinhood.com'
const CHAIN_ID = 4663
const NONCE_MS = 10 * 60_000
const PASS_MS = 7 * 24 * 3_600_000
const BALANCE_MS = 5 * 60_000
const BALANCE_OF = '0x70a08231' // balanceOf(address), from `cast sig`
const enc = new TextEncoder()
const hex = (b) => Buffer.from(b).toString('hex')
const isAddress = (a) => typeof a === 'string' && /^0x[0-9a-fA-F]{40}$/.test(a)
export const whole = (wei) => (wei / 10n ** 18n).toString()

// EIP-55: the sign-in standard wants the address checksummed.
export function checksum(address) {
  const a = address.toLowerCase().slice(2)
  const h = hex(keccak_256(enc.encode(a)))
  return '0x' + [...a].map((c, i) => (parseInt(h[i], 16) >= 8 ? c.toUpperCase() : c)).join('')
}

const nonces = new Map() // nonce -> expiry; each one signs in once

// The message the wallet shows. `origin` is the page's own origin, already checked by the caller.
export function signInMessage(address, origin, now = Date.now()) {
  if (!isAddress(address)) return null
  for (const [n, exp] of nonces) if (exp < now) nonces.delete(n)
  if (nonces.size >= 20_000) return null // Known limit: one global ceiling; per-IP limits sit in front of this
  const nonce = randomBytes(12).toString('hex')
  nonces.set(nonce, now + NONCE_MS)
  return [
    `${new URL(origin).host} wants you to sign in with your Ethereum account:`,
    checksum(address),
    '',
    'Sign in to Argyro to show you hold $ARGYRO. This is not a transaction: no gas, nothing to approve.',
    '',
    `URI: ${origin}`,
    'Version: 1',
    `Chain ID: ${CHAIN_ID}`,
    `Nonce: ${nonce}`,
    `Issued At: ${new Date(now).toISOString()}`,
  ].join('\n')
}

// EIP-191 personal_sign digest: what wallets actually sign.
const personalHash = (message) => {
  const m = enc.encode(message)
  return keccak_256(Buffer.concat([enc.encode(`\x19Ethereum Signed Message:\n${m.length}`), m]))
}

// { address } (lower case) when the signature is the message's own wallet and the nonce is ours and fresh, else { error }.
export function verifySignIn(message, signature, originOk, now = Date.now()) {
  if (typeof message !== 'string' || message.length > 1_000 || typeof signature !== 'string') return { error: 'bad request' }
  const lines = message.split('\n')
  const head = /^(\S+) wants you to sign in with your Ethereum account:$/.exec(lines[0] ?? '')
  const field = (k) => lines.find((l) => l.startsWith(k + ': '))?.slice(k.length + 2)
  const uri = field('URI') ?? ''
  const nonce = field('Nonce') ?? ''
  let host = ''
  try {
    host = new URL(uri).host
  } catch {}
  if (!head || !isAddress(lines[1]) || !originOk(uri) || host !== head[1]) return { error: 'This is not an Argyro sign-in.' }
  const exp = nonces.get(nonce)
  if (!exp || exp < now) return { error: 'This sign-in expired. Try again.' }
  const sig = /^0x([0-9a-fA-F]{130})$/.exec(signature)?.[1]
  if (!sig) return { error: 'The signature did not read.' }
  const bytes = Buffer.from(sig, 'hex')
  const recid = bytes[64] >= 27 ? bytes[64] - 27 : bytes[64]
  if (recid !== 0 && recid !== 1) return { error: 'The signature did not read.' }
  let signer
  try {
    const rs = Buffer.concat([Buffer.of(recid), bytes.subarray(0, 64)])
    const pub = secp256k1.Signature.fromBytes(rs, 'recovered').recoverPublicKey(personalHash(message)).toBytes(false)
    signer = '0x' + hex(keccak_256(pub.subarray(1))).slice(-40)
  } catch {
    return { error: 'The signature did not read.' }
  }
  if (signer !== lines[1].toLowerCase()) return { error: 'The signature is not from this wallet.' }
  nonces.delete(nonce)
  return { address: signer }
}

// The pass: address and expiry under an HMAC with a key that never leaves this machine.
let secret = randomBytes(32)
export function passKey(file) {
  try {
    secret = readFileSync(file)
  } catch {
    writeFileSync(file, secret, { mode: 0o600 })
  }
}
const mac = (s) => createHmac('sha256', secret).update(s).digest('base64url')
export function passFor(address, now = Date.now()) {
  const body = `${address}.${now + PASS_MS}`
  return `${body}.${mac(body)}`
}
// The pass's wallet (lower case) while it is ours and unexpired, else null.
export function readPass(pass, now = Date.now()) {
  const m = typeof pass === 'string' && /^(0x[0-9a-f]{40})\.(\d{13})\.([\w-]{43})$/.exec(pass)
  if (!m || Number(m[2]) < now) return null
  const want = Buffer.from(mac(`${m[1]}.${m[2]}`))
  const got = Buffer.from(m[3])
  return want.length === got.length && timingSafeEqual(want, got) ? m[1] : null
}

// The wallet's $ARGYRO in wei, read from the chain and kept for a few minutes. Throws when the chain does not answer.
const balances = new Map() // address -> { at, value }
export async function balanceOf(address) {
  const c = balances.get(address)
  if (c && Date.now() - c.at < BALANCE_MS) return c.value
  const r = await fetch(RPC, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: TOKEN, data: BALANCE_OF + address.slice(2).padStart(64, '0') }, 'latest'] }),
    signal: AbortSignal.timeout(8_000),
  })
  const j = await r.json()
  if (typeof j.result !== 'string' || !/^0x[0-9a-fA-F]{1,64}$/.test(j.result)) throw new Error('balanceOf: ' + (j.error?.message ?? 'no result'))
  const value = BigInt(j.result)
  if (balances.size > 50_000) balances.clear()
  balances.set(address, { at: Date.now(), value })
  return value
}

// Self-check: node holder.mjs
if (import.meta.url === `file://${process.argv[1]}`) {
  const { strict: assert } = await import('node:assert')
  const origin = 'https://argyro.io'
  const ok = (u) => u === origin
  assert.equal(checksum('0x5aaeb6053f3e94c9b9a09f33669435e7ef1beaed'), '0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed') // EIP-55 vector
  const key = secp256k1.utils.randomSecretKey()
  const address = '0x' + hex(keccak_256(secp256k1.getPublicKey(key, false).subarray(1))).slice(-40)
  const sign = (msg) => {
    const s = secp256k1.sign(personalHash(msg), key, { prehash: false, format: 'recovered' }) // [recid, r, s]
    return '0x' + hex(s.subarray(1)) + (27 + s[0]).toString(16)
  }
  const msg = signInMessage(address, origin)
  assert.match(msg, /^argyro\.io wants you to sign in/)
  assert.equal(verifySignIn(msg.replace('Version: 1', 'Version: 2'), sign(msg), ok).error, 'The signature is not from this wallet.')
  assert.deepEqual(verifySignIn(msg, sign(msg), ok), { address })
  assert.equal(verifySignIn(msg, sign(msg), ok).error, 'This sign-in expired. Try again.') // the nonce is spent
  const other = signInMessage(address, origin)
  assert.equal(verifySignIn(other, sign(other), () => false).error, 'This is not an Argyro sign-in.')
  assert.equal(verifySignIn(other, sign(other), ok, Date.now() + NONCE_MS + 1).error, 'This sign-in expired. Try again.')
  const pass = passFor(address)
  assert.equal(readPass(pass), address)
  assert.equal(readPass(pass.slice(0, -2) + (pass.endsWith('AA') ? 'BB' : 'AA')), null)
  assert.equal(readPass(pass, Date.now() + PASS_MS + 1), null)
  assert.equal(readPass(pass.replace(address, '0x' + '1'.repeat(40))), null)
  console.log('holder self-check ok')
}
