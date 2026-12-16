import { isShowable } from '../../config.ts'
import type { ToolDef } from '../../contracts.ts'
import { dirOf, fmtNum, fmtUsd, fmtUtc, shortAddr } from '../../ui/format.ts'
import { hidden, link, poll, short, type Row } from '../lib.ts'

// Is money going into or out of Robinhood Chain launches? Every buy and sell on a launch's curve since this page opened
// (plus the 50 just before), buys minus sells in dollars, over the last 30 minutes. With under 5 swaps in 30 minutes
// the window widens, up to 2 hours, and says so.

const WINDOW_MS = 30 * 60_000
const WIDEST_MS = 2 * 3_600_000
const MIN_SWAPS = 5
const LOUD_USD = 1_000 // a swap this big goes to the feed

interface Swap {
  at: number
  txHash: string
  trader: string
  isBuy: boolean
  usd: number
  token: { address: string; symbol: string; imageUrl: string | null }
}
type Flow = { key: string; at: number; usd: number; buy: boolean; symbol: string; token: string; trader: string; tx: string; logo?: string }

const span = (ms: number) => {
  const min = Math.max(1, Math.ceil(ms / 60_000))
  return min < 60 ? `${min} min` : `${fmtNum(min / 60, 1)} h`
}

const tool: ToolDef = {
  slug: 'launch-flow',
  name: 'Launch flow',
  ask: 'Is money going into or out of Robinhood Chain launches right now?',
  summary: 'Net buys minus sells across launches, minute by minute, for the last 30 minutes.',
  sources: ['launches'],
  calls: [
    { source: 'launches', call: 'GET /api/swaps/recent?limit=50', everyMs: 5_000 },
  ],
  readout: 'step',
  cadenceMs: 5_000,
  keywords: ['flow', 'money', 'in', 'out', 'net', 'buys', 'sells', 'inflow', 'outflow', 'launches', 'robinhood', 'volume',
    'buying', 'selling'],
  coins: ['ETH'],
  version: '0.1.0',
  author: 'house',
  file: 'src/tools/seed/launch-flow.ts',

  run(ctx, set) {
    const { kit } = ctx
    const flows = new Map<string, Flow>() // by tx + token

    poll(ctx, 5_000, async () => {
      const res = await kit.launches.get<{ swaps: Swap[] }>('/api/swaps/recent?limit=50', 3_000)
      let dropped = 0
      for (const s of res.swaps) {
        const { token, isBuy: buy } = s
        if (!isShowable(token)) {
          dropped++
          continue
        }
        const key = s.txHash + ':' + token.address
        if (flows.has(key) || !Number.isFinite(s.usd)) continue
        const logo = token.imageUrl ?? undefined
        flows.set(key, { key, at: s.at, usd: s.usd, buy, symbol: token.symbol, token: token.address, trader: s.trader, tx: s.txHash, logo })
        if (s.usd < LOUD_USD) continue
        ctx.emit({
          id: `swap:${key}`,
          kind: 'flow',
          at: s.at,
          text: `${fmtUsd(s.usd)} ${buy ? 'buy' : 'sell'} of ${token.symbol}.`,
          value: fmtUsd(buy ? s.usd : -s.usd, true),
          dir: buy ? 'up' : 'down',
          subject: { symbol: token.symbol, logo, address: token.address },
          href: link.rhTx(s.txHash),
        })
      }
      hidden(ctx, dropped)

      const now = Date.now()
      for (const [k, f] of flows) if (f.at < now - WIDEST_MS) flows.delete(k)
      const all = [...flows.values()].sort((a, b) => a.at - b.at)
      let win = all.filter((f) => f.at >= now - WINDOW_MS)
      if (win.length < MIN_SWAPS) win = all.slice(-MIN_SWAPS)
      if (!win.length) return

      let net = 0
      let bought = 0
      let sold = 0
      const series = [{ t: win[0].at - 1, v: 0 }]
      for (const f of win) {
        net += f.buy ? f.usd : -f.usd
        if (f.buy) bought += f.usd
        else sold += f.usd
        series.push({ t: f.at, v: net })
      }
      const last = span(now - win[0].at)

      set({
        at: win.at(-1)!.at,
        value: fmtUsd(net, true),
        dir: dirOf(net),
        label: `net into launches, ${last}`,
        answer: net >= 0
          ? `Launches took in ${fmtUsd(net)} more than they paid out in the last ${last}.`
          : `Launches paid out ${fmtUsd(-net)} more than they took in over the last ${last}.`,
        stats: [
          { label: 'Swaps', value: fmtNum(win.length) },
          bought ? { label: 'Buys', value: fmtUsd(bought), dir: 'up' } : { label: 'Buys', value: 'none' },
          sold ? { label: 'Sells', value: fmtUsd(sold), dir: 'down' } : { label: 'Sells', value: 'none' },
        ],
        zero: true,
        series,
        columns: ['Time', 'Token', 'Side', 'Size', 'Wallet'],
        rows: win.slice(-30).reverse().map((f): Row => ({
          logo: f.logo,
          cells: [fmtUtc(f.at), short(f.symbol), f.buy ? 'Buy' : 'Sell', fmtUsd(f.usd), shortAddr(f.trader)],
          dir: f.buy ? 'up' : 'down',
          href: link.rhTx(f.tx),
        })),
      })
    })

    return () => {}
  },
}

export default tool
