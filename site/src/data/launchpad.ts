import { cached } from './cache.ts'
import { LAUNCH_API } from './sources.ts'

// An HTTP failure with its status, so callers can tell "no such token" (404) from "busy" (429, 503).
export class HttpError extends Error {
  readonly status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

// When the API says slow down (429) or busy (503), every call waits: retry-after when the browser may read it,
// else 2 s doubling to 30 s. Any good answer clears it.
let pausedUntil = 0
let backoffMs = 0

// GET one route of the launch indexer's API (indexer/index.mjs), e.g. launchpad('/api/tokens?sort=trending&limit=10').
// Repeat reads within ttlMs come from the cache.
export function launchpad<T>(path: string, ttlMs = 10_000): Promise<T> {
  return cached('lp ' + path, ttlMs, async () => {
    const wait = pausedUntil - Date.now()
    if (wait > 0) await new Promise((r) => setTimeout(r, wait))
    // no-store: every read goes to the network; the cache above already shares repeat reads
    const res = await fetch(LAUNCH_API + path, { cache: 'no-store', signal: AbortSignal.timeout(10_000) })
    if (res.status === 429 || res.status === 503) {
      const after = Number(res.headers.get('retry-after'))
      backoffMs = Math.min(30_000, backoffMs ? backoffMs * 2 : 2_000)
      pausedUntil = Date.now() + (after > 0 ? Math.min(60, after) * 1000 : backoffMs)
    }
    if (!res.ok) throw new HttpError(`launchpad ${path}: HTTP ${res.status}`, res.status)
    backoffMs = 0
    return (await res.json()) as T
  })
}

// True when the indexer answers the token's card, so the launch tools read it: a curve launch, or one launched straight
// into its own pool (an instant launch, from an indexer that reads those). False for any other token, or while it is away.
export const isLaunch = (address: string) => launchpad(`/api/tokens/${address}`, 10_000).then(() => true, () => false)
