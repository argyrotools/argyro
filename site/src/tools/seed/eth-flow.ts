import type { ToolDef } from '../../contracts.ts'
import { dirOf, fmtPct, fmtUsd, fmtUtc } from '../../ui/format.ts'
import { ETH, poll } from '../lib.ts'

// Are people buying or selling ETH on Robinhood Chain: USD of ETH bought against USD of ETH sold in the chain's ETH
// pools over the last hour, minute by minute. The line is the running net (buys minus sells) through the hour. A
// minute with $20k or more net one way goes to the feed.

const LOUD_USD = 20_000

type Minute = { at: number; buyUsd: number; sellUsd: number; buys: number; sells: number }
type Flow = { minutes: Minute[]; buyUsd: number; sellUsd: number; buys: number; sells: number }

const tool: ToolDef = {
  slug: 'eth-flow',
  name: 'ETH flow',
  ask: 'Are people buying or selling ETH on Robinhood Chain this hour?',
  summary: 'ETH bought against ETH sold in the chain’s ETH pools over the last hour, minute by minute.',
  sources: ['pools'],
  calls: [{ source: 'pools', call: 'GET /api/eth/flow?minutes=60', everyMs: 10_000 }],
  readout: 'line',
  cadenceMs: 10_000,
  keywords: ['flow', 'buying', 'selling', 'buyers', 'sellers', 'net', 'pressure', 'inflow', 'outflow', 'taker',
    'takers', 'demand', 'eth', 'swaps'],
  coins: ['ETH'],
  version: '0.1.0',
  author: 'house',
  file: 'src/tools/seed/eth-flow.ts',

  run(ctx, set) {
    const { kit } = ctx
    const told = new Set<number>()

    poll(ctx, 10_000, async () => {
      const f = await kit.pools.get<Flow>('/api/eth/flow?minutes=60', 8_000)
      if (!f.minutes.length || !(f.buyUsd + f.sellUsd > 0)) return
      const net = f.buyUsd - f.sellUsd
      let run = 0
      const series = f.minutes.map((m) => ({ t: m.at, v: (run += m.buyUsd - m.sellUsd) }))
      set({
        at: f.minutes.at(-1)!.at,
        value: fmtUsd(net, true),
        dir: dirOf(net),
        label: 'net buying, last hour',
        answer: `In the last hour ${fmtUsd(f.buyUsd)} of ETH was bought and ${fmtUsd(f.sellUsd)} sold on Robinhood Chain.`,
        subject: ETH,
        stats: [
          { label: 'Bought', value: fmtUsd(f.buyUsd), dir: 'up' },
          { label: 'Sold', value: fmtUsd(f.sellUsd), dir: 'down' },
          { label: 'Buy share', value: fmtPct((f.buyUsd / (f.buyUsd + f.sellUsd)) * 100, 0) },
        ],
        series,
        zero: true,
      })
      // The last complete minutes only: the current one is still filling.
      for (const m of f.minutes.slice(-6, -1)) {
        const n = m.buyUsd - m.sellUsd
        if (Math.abs(n) < LOUD_USD || told.has(m.at)) continue
        told.add(m.at)
        ctx.emit({
          id: `eth-flow:${m.at}`,
          kind: 'flow',
          at: m.at,
          text: `${fmtUsd(Math.abs(n))} net ETH ${n > 0 ? 'buying' : 'selling'} in the minute to ${fmtUtc(m.at + 60_000, false)} UTC.`,
          value: fmtUsd(n, true),
          dir: dirOf(n),
          subject: ETH,
        })
      }
    })

    return () => {}
  },
}

export default tool
