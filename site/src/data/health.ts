import { useSyncExternalStore } from 'react'
import type { SourceHealth } from '../contracts.ts'
import { rpc, type Block } from './robinhood.ts'
import { launchpad } from './launchpad.ts'

// Live health of the three sources, for the nav's ETH chip and the data kit section. Polls run only while something
// on the page reads it (stopped 2 s after the last reader leaves) and skip while the tab is hidden. Every call here
// is one the shelf tools make too, through the same caches: the block (chain-pulse), ETH's pools (eth-price) and the
// graduating list (graduation-watch) cost nothing extra.

type Stats = { launched24h: number; swaps24h: number }
type Health = { indexer?: { behindSeconds?: number } }
type Page = { total: number }
type Eth = { price: number; change24hPct: number | null; swaps1h: number; volume1hUsd: number; depthUpUsd: number }

let snap: SourceHealth = { robinhood: {}, launches: {}, pools: {} }
const listeners = new Set<() => void>()
let readers = 0
let stopTimer: ReturnType<typeof setTimeout> | undefined
let stopAll: (() => void) | undefined
let notifyTimer: ReturnType<typeof setTimeout> | undefined

function patch<K extends keyof SourceHealth>(key: K, part: Partial<SourceHealth[K]>) {
  const prev = snap[key] as Record<string, unknown>
  if (Object.entries(part).every(([k, v]) => prev[k] === v)) return
  snap = { ...snap, [key]: { ...prev, ...part } }
  notifyTimer ??= setTimeout(() => {
    notifyTimer = undefined
    for (const fn of listeners) fn()
  }, 200)
}

// Run fn now and then every ms while the tab is visible. Failures wait for the next turn.
function every(ms: number, fn: () => Promise<unknown> | void) {
  const tick = () => {
    if (document.visibilityState !== 'hidden') Promise.resolve(fn()).catch(() => {})
  }
  tick()
  const id = setInterval(tick, ms)
  return () => clearInterval(id)
}

function start() {
  const blocks: { at: number; n: number }[] = []
  const stops = [
    // Same path and cache as eth-price and eth-depth (5 s), so a page running them reads ETH once.
    every(5_000, async () => {
      const e = await launchpad<Eth>('/api/eth', 4_000)
      if (!(e.price > 0)) return
      patch('pools', {
        eth: { price: e.price, change24hPct: e.change24hPct ?? 0 },
        depthUsd: e.depthUpUsd,
        swaps1h: e.swaps1h,
        volume1hUsd: e.volume1hUsd,
        at: Date.now(),
      })
    }),
    // Same path and cache as swap-cost.
    every(30_000, async () => {
      const g = await launchpad<{ swap: { usd: number } }>('/api/gas', 20_000)
      if (g.swap?.usd > 0) patch('pools', { swapUsd: g.swap.usd, at: Date.now() })
    }),
    // Every 4 s, and the 1.9 s cache means a page that also runs chain-pulse (2 s) mostly reuses its block.
    every(4_000, async () => {
      const b = await rpc<Block>('eth_getBlockByNumber', ['latest', false], 1_900)
      const now = Date.now()
      const n = Number(b.number)
      blocks.push({ at: now, n })
      while (blocks.length > 2 && now - blocks[0].at > 30_000) blocks.shift()
      const first = blocks[0]
      patch('robinhood', {
        block: n,
        blocksPerSec: now > first.at ? ((n - first.n) * 1000) / (now - first.at) : undefined,
        baseFeeGwei: b.baseFeePerGas ? Number(b.baseFeePerGas) / 1e9 : undefined,
        txInBlock: b.transactions.length,
        at: now,
      })
    }),
    every(30_000, async () => {
      const s = await launchpad<Stats>('/api/stats', 10_000)
      patch('launches', { launched24h: s.launched24h, swaps24h: s.swaps24h, at: Date.now() })
    }),
    every(15_000, async () => {
      const h = await launchpad<Health>('/health', 5_000)
      const lag = h.indexer?.behindSeconds
      if (typeof lag === 'number') patch('launches', { lagSeconds: lag, at: Date.now() })
    }),
    every(10_000, async () => {
      const g = await launchpad<Page>('/api/tokens?stage=graduating&sort=progress&limit=24', 10_000)
      patch('launches', { graduating: g.total, at: Date.now() })
    }),
  ]
  return () => stops.forEach((s) => s())
}

function subscribe(fn: () => void) {
  listeners.add(fn)
  readers++
  clearTimeout(stopTimer)
  stopAll ??= start()
  return () => {
    listeners.delete(fn)
    if (--readers) return
    stopTimer = setTimeout(() => {
      stopAll?.()
      stopAll = undefined
    }, 2_000)
  }
}

const read = () => snap

export function useSourceHealth(): SourceHealth {
  return useSyncExternalStore(subscribe, read, read)
}
