import type { ToolDef } from '../../contracts.ts'
import { fmtNum, fmtPrice, fmtUsd, fmtUtc } from '../../ui/format.ts'
import { count, ETH, link, poll, type EthSwap } from '../lib.ts'

// Every ETH swap of $1k or more in ETH's own pools on Robinhood Chain (ETH and WETH against USDG), as it happens:
// side, size, price and the transaction. The indexer keeps the last 24 h; the table shows the newest 30.

const MIN_USD = 1_000
const HOUR = 3_600_000

const tool: ToolDef = {
  slug: 'big-prints',
  name: 'Big prints',
  ask: 'Show every ETH swap over $1k on Robinhood Chain as it happens.',
  summary: 'ETH swaps of $1k or more in the chain’s ETH pools, with side, size, price and the transaction.',
  sources: ['pools'],
  calls: [{ source: 'pools', call: 'GET /api/eth/swaps?minUsd=1000&limit=50', everyMs: 5_000 }],
  readout: 'table',
  cadenceMs: 5_000,
  keywords: ['big', 'prints', 'print', 'swaps', 'swap', 'trades', 'whale', 'whales', 'large', 'biggest', 'size', '1k',
    'huge', 'eth', 'usdg', 'block'],
  coins: ['ETH'],
  version: '0.2.0',
  author: 'house',
  file: 'src/tools/seed/big-prints.ts',

  run(ctx, set) {
    const { kit } = ctx
    const seen = new Set<string>()

    poll(ctx, 5_000, async () => {
      const { swaps } = await kit.pools.get<{ swaps: EthSwap[] }>(`/api/eth/swaps?minUsd=${MIN_USD}&limit=50`, 4_000)
      if (!swaps.length) return
      const now = Date.now()
      const hour = swaps.filter((s) => s.at >= now - HOUR)
      const top = (hour.length ? hour : swaps).reduce((a, b) => (b.usd > a.usd ? b : a))
      const sum = (label: string, buy: boolean) => {
        const usd = hour.reduce((s, x) => s + (x.isBuy === buy ? x.usd : 0), 0)
        return usd ? { label, value: fmtUsd(usd), dir: buy ? ('up' as const) : ('down' as const) } : { label, value: 'none' }
      }
      const when = hour.length ? 'in the last hour' : `since ${fmtUtc(top.at, false)} UTC`
      set({
        at: swaps[0].at,
        value: fmtUsd(top.usd),
        dir: top.isBuy ? 'up' : 'down',
        label: hour.length ? 'top swap, last hour' : 'latest big swap',
        answer: `Biggest ETH swap ${when}: ${fmtUsd(top.usd)} ${top.isBuy ? 'bought' : 'sold'} at ${fmtPrice(top.price)}.`,
        subject: ETH,
        stats: [
          { label: 'Over $1k, 1 h', value: count(hour.length) },
          sum('Bought', true),
          sum('Sold', false),
        ],
        bars: swaps.slice(0, 24).reverse().map((s) => ({ label: 'ETH', value: s.isBuy ? s.usd : -s.usd, display: fmtUsd(s.usd), dir: s.isBuy ? 'up' : 'down' })),
        columns: ['Time', 'Side', 'Size', 'ETH', 'Price'],
        rows: swaps.slice(0, 30).map((s) => ({
          cells: [fmtUtc(s.at), s.isBuy ? 'Buy' : 'Sell', fmtUsd(s.usd), fmtNum(s.eth, 3), fmtPrice(s.price)],
          dir: s.isBuy ? 'up' : 'down',
          href: link.rhTx(s.txHash),
        })),
      })
      // The feed gets the last hour's prints, each once.
      for (const s of hour) {
        const id = `print:${s.txHash}:${s.pool}`
        if (seen.has(id)) continue
        seen.add(id)
        ctx.emit({
          id,
          kind: 'print',
          at: s.at,
          text: `${fmtUsd(s.usd)} ETH ${s.isBuy ? 'buy' : 'sell'} at ${fmtPrice(s.price)}.`,
          value: fmtUsd(s.usd),
          dir: s.isBuy ? 'up' : 'down',
          subject: ETH,
          href: link.rhTx(s.txHash),
        })
      }
      if (seen.size > 5_000) seen.clear()
    })

    return () => {}
  },
}

export default tool
