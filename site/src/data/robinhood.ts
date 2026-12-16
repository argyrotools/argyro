import { cached } from './cache.ts'
import { RH_RPC } from './sources.ts'

// Minimal JSON-RPC 2.0 client for Robinhood Chain. The node answers quantities as hex strings.
// Calls made in the same tick go out as one JSON-RPC batch (up to 50), so a tool that asks for the block number and
// the latest block makes one request. ttlMs > 0 serves a repeat of the same call from the cache.
let nextId = 0
const MAX_BATCH = 50

type Call = { id: number; method: string; params: unknown[]; resolve: (v: unknown) => void; reject: (e: Error) => void }
type Answer = { id: number; result?: unknown; error?: { code: number; message: string } }
let queue: Call[] = []

// When the node refuses (rate limit, outage, a CORS-less 429 that shows up as a network error), every call fails at
// once instead of asking again: 2 s doubling to 60 s. Tools keep their last reading and retry on their own backoff.
// Any good answer clears it.
let pausedUntil = 0
let backoffMs = 0

async function flush() {
  const calls = queue.splice(0, MAX_BATCH)
  if (queue.length) queueMicrotask(flush)
  if (Date.now() < pausedUntil) {
    for (const c of calls) c.reject(new Error(`chain ${c.method}: paused after a refusal`))
    return
  }
  const body = calls.map(({ id, method, params }) => ({ jsonrpc: '2.0', id, method, params }))
  try {
    const res = await fetch(RH_RPC, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body.length === 1 ? body[0] : body),
      signal: AbortSignal.timeout(10_000),
    })
    if (!res.ok) throw new Error('HTTP ' + res.status)
    const json = (await res.json()) as Answer | Answer[]
    backoffMs = 0
    const byId = new Map((Array.isArray(json) ? json : [json]).map((a) => [a.id, a]))
    for (const c of calls) {
      const a = byId.get(c.id)
      if (!a) c.reject(new Error(`chain ${c.method}: no answer`))
      else if (a.error) c.reject(new Error(`chain ${c.method}: ${a.error.code} ${a.error.message}`))
      else c.resolve(a.result)
    }
  } catch (err) {
    backoffMs = Math.min(60_000, backoffMs ? backoffMs * 2 : 2_000)
    pausedUntil = Date.now() + backoffMs
    for (const c of calls) c.reject(new Error(`chain ${c.method}: ${(err as Error).message}`))
  }
}

export function rpc<T = unknown>(method: string, params: unknown[] = [], ttlMs = 0): Promise<T> {
  const send = () =>
    new Promise<T>((resolve, reject) => {
      if (!queue.length) queueMicrotask(flush)
      queue.push({ id: ++nextId, method, params, resolve: resolve as (v: unknown) => void, reject })
    })
  return ttlMs > 0 ? cached('rpc ' + method + JSON.stringify(params), ttlMs, send) : send()
}

// Hex fields as the node sends them (number, timestamp in seconds, gas, base fee in wei).
export interface Block {
  number: string
  hash: string
  timestamp: string
  gasUsed: string
  gasLimit: string
  baseFeePerGas?: string
  transactions: string[]
}

export const chainId = async () => Number(await rpc<string>('eth_chainId'))
export const blockNumber = async () => Number(await rpc<string>('eth_blockNumber'))
export const getBlock = (tag: number | 'latest' = 'latest') =>
  rpc<Block>('eth_getBlockByNumber', [tag === 'latest' ? tag : '0x' + tag.toString(16), false])
// Native ETH balance in wei.
export const getBalance = async (address: string) => BigInt(await rpc<string>('eth_getBalance', [address, 'latest']))
