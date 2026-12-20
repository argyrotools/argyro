import { isShowable } from '../config.ts'
import type { DataKit, Reading, ToolContext } from '../contracts.ts'
import { HttpError } from '../data/launchpad.ts'
import { fmtNum } from '../ui/format.ts'

// Helpers shared by the seed tools: polling, hidden-name filtering, logos, explorer links and the launch card shape.

// The runtime listens here for what a tool's helpers notice: hidden names filtered, a token that is not there.
export interface RunHooks {
  hidden(n: number): void
  notFound(): void
}
export const hooks = new WeakMap<ToolContext, RunHooks>()

// The token is not a launch, or is one the site never shows.
export class NotFound extends Error {}
const isNotFound = (e: unknown) => e instanceof NotFound || (e instanceof HttpError && e.status === 404)

export function sleep(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(t)
      signal.removeEventListener('abort', done)
      resolve()
    }
    const t = setTimeout(done, ms)
    signal.addEventListener('abort', done)
    if (signal.aborted) done()
  })
}

function whenVisible(signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    const check = () => {
      if (document.visibilityState === 'hidden' && !signal.aborted) return
      document.removeEventListener('visibilitychange', check)
      signal.removeEventListener('abort', check)
      resolve()
    }
    document.addEventListener('visibilitychange', check)
    signal.addEventListener('abort', check)
    check()
  })
}

const BACKOFF = [1_000, 2_000, 4_000, 8_000, 30_000]

// Calls fn now, then every everyMs until the run stops (everyMs 0: until it succeeds once). A failure retries after
// 1, 2, 4, 8, then every 30 s (the runtime already saw the failed call through the kit). Waits while the tab is
// hidden. Stops for good on a token that is not there.
export function poll(ctx: ToolContext, everyMs: number, fn: () => Promise<void>, firstDelayMs = 0) {
  const { signal } = ctx
  void (async () => {
    let fails = 0
    if (firstDelayMs) await sleep(firstDelayMs, signal)
    while (!signal.aborted) {
      await whenVisible(signal)
      if (signal.aborted) return
      try {
        await fn()
        if (!everyMs) return
        fails = 0
      } catch (e) {
        if (isNotFound(e)) {
          hooks.get(ctx)?.notFound()
          return
        }
        fails++
      }
      await sleep(fails ? BACKOFF[Math.min(fails, BACKOFF.length) - 1] : everyMs, signal)
    }
  })()
}

// Tells the run how many names a tool just dropped with isShowable() or isHiddenSymbol() (src/config.ts).
export const hidden = (ctx: ToolContext, n: number) => hooks.get(ctx)?.hidden(n)

// Self-hosted coin icons (scripts/fetch-coin-logos.mjs): ETH, and the coins a sentence may name.
export const coinLogo = (coin: string) => '/logos/coins/' + coin + '.webp'

// ETH, the subject of every pool tool: Robinhood Chain runs on it.
export const ETH = { symbol: 'ETH', logo: coinLogo('ETH') }

const RH = 'https://robinhoodchain.blockscout.com/' // the Robinhood Chain explorer
export const link = {
  rhTx: (hash: string) => RH + 'tx/' + hash,
  rhAddress: (a: string) => RH + 'address/' + a,
  rhToken: (a: string) => RH + 'token/' + a,
  chart: (a: string) => 'https://dexscreener.com/robinhood/' + a, // DexScreener's id for Robinhood Chain
  // The same page as an embed: chart and trades, no info panel. A token address opens its busiest pair.
  chartEmbed: (a: string) =>
    'https://dexscreener.com/robinhood/' + a + '?embed=1&loadChartSettings=0&chartLeftToolbar=0&chartDefaultOnMobile=1&theme=dark&chartTheme=dark&info=0&trades=1&interval=15',
  buy: (a: string) => 'https://app.uniswap.org/swap?chain=robinhood&outputCurrency=' + a,
  pons: (a: string) => 'https://ponsfamily.com/launchpad/' + a, // the token's page on Pons, where it launched
  check: (a: string) => '/t/launch-check?token=' + a,
}

// Long launch symbols are cut for rows and plates; the full one stays in titles and aria labels.
// Counts in stats: a quiet window says so in words instead of showing 0.
export const count = (n: number, zero = 'none') => (n > 0 ? fmtNum(n) : zero)

// A table row may carry the logo of the coin or token it is about; the full view draws it in the first column.
export type Row = NonNullable<Reading['rows']>[number] & { logo?: string }

export const short = (symbol: string, max = 10) => (symbol.length > max ? symbol.slice(0, max - 1) + '…' : symbol)

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export const dayName = (ms: number) => DAYS[new Date(ms).getUTCDay()]

// Integer amount string in the smallest unit -> whole units, as a float for display.
export const units = (amount: string, decimals = 18) => Number(BigInt(amount)) / 10 ** decimals

// ---------- Robinhood Chain launches ----------

// The token card the launch API answers with (src/data/sources.ts). Launches paired with ETH; USD values use the
// ETH price at the time of the answer. Counts and volumes cover the indexer's window: trades of the last 24 h.
export interface LaunchCard {
  address: string
  name: string
  symbol: string
  imageUrl: string | null
  creator: string
  launchedAt: number
  lastTradeAt: number | null
  swaps24h: number
  traders1h: number // wallets that bought or sold in the last hour
  buyers1h: number // wallets that bought in the last hour
  volume1hUsd: number
  marketCapUsd: number | null // a curve launch's: null once graduated (the price then lives in the pool); an instant launch's: from its pool price
  volume24hUsd: number
  creatorFees24hUsd: number // the creator's own fee on every trade of the last 24 h, read off each trade
  creatorFeeBps: number | null // the launch's creator fee, from its latest trade (100 = 1%)
  graduation: { stage: 'new' | 'graduating' | 'graduated'; progressBps: number; graduatedAt: number | null }
  instant: boolean // opened straight into its own pool, no curve: graduation reads 'graduated' with graduatedAt null
}
export interface CardPage {
  tokens: LaunchCard[]
  total: number
  page: number
  pages: number
}

export const logoOf = (c: { imageUrl: string | null }) => c.imageUrl ?? undefined

// The launch closest to graduating: the default token for token tools. Same calls as graduation-watch, so the
// answer usually comes from the cache.
export const GRADUATING = '/api/tokens?stage=graduating&sort=progress&limit=24'
export const NEAR_GRADUATING = '/api/tokens?stage=new&sort=progress&limit=12'
export async function closestToGraduating(kit: DataKit): Promise<{ address: string; symbol: string }> {
  for (const path of [GRADUATING, NEAR_GRADUATING]) {
    const page = await kit.launches.get<CardPage>(path, 10_000)
    const top = page.tokens.find((t) => isShowable(t) && t.graduation.progressBps < 10_000)
    if (top) return { address: top.address, symbol: top.symbol }
  }
  throw new Error('no launch is on its way to graduating')
}

// ---------- ETH's pools on Robinhood Chain ----------

// What the indexer answers about ETH's own pools on the chain (ETH or WETH against USDG, the busiest five). Depth is
// the USDG it takes to move a pool's price 1%, from its live liquidity.
export interface EthPool {
  id: string // the pool's id in the chain's pool manager
  eth: 'ETH' | 'WETH'
  fee: number // millionths; 8388608 = a fee the pool sets itself
  price: number | null
  lastSwapAt: number | null
  swaps1h: number
  depthUpUsd: number
  depthDownUsd: number
}
export interface EthNow {
  at: number
  price: number // the median of the pools that traded in the last 10 minutes
  change1hPct: number | null
  change24hPct: number | null
  history: [number, number][] // the last hour, one price a minute, oldest first
  swaps1h: number
  volume1hUsd: number
  depthUpUsd: number
  depthDownUsd: number
  pools: EthPool[]
}
export interface EthSwap { at: number; txHash: string; pool: string; isBuy: boolean; eth: number; usd: number; price: number }
export const ETH_NOW = '/api/eth'

const DYNAMIC_FEE = 0x800000
// 'ETH/USDG, 0.01%, 0x2410': the pair, its fee and the start of its id (two pools can share a pair and a fee).
export const poolName = (p: EthPool) =>
  `${p.eth}/USDG, ${p.fee === DYNAMIC_FEE ? 'own fee' : +(p.fee / 10_000).toFixed(4) + '%'}, ${p.id.slice(0, 6)}`
