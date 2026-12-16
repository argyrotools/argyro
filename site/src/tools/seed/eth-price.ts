import type { ToolDef } from '../../contracts.ts'
import { dirOf, fmtPct, fmtPrice, fmtUsd } from '../../ui/format.ts'
import { ETH, ETH_NOW, poll, type EthNow } from '../lib.ts'

// ETH's price on Robinhood Chain, from the chain's own ETH/USDG pools: the median of the busiest pools that traded in
// the last 10 minutes, with the last hour drawn minute by minute. A move of 1% or more within the hour goes to the feed.

const LOUD_PCT = 1

const tool: ToolDef = {
  slug: 'eth-price',
  name: 'ETH price on chain',
  ask: 'What is ETH trading at on Robinhood Chain right now?',
  summary: 'ETH’s price in the chain’s own ETH/USDG pools, the last hour drawn, with its 1 h and 24 h change.',
  sources: ['pools'],
  calls: [{ source: 'pools', call: 'GET ' + ETH_NOW, everyMs: 5_000 }],
  readout: 'line',
  cadenceMs: 5_000,
  keywords: ['price', 'eth', 'ether', 'ethereum', 'usdg', 'chart', 'change', 'pump', 'dump', 'trading', 'worth',
    'value', 'now', 'today'],
  coins: ['ETH'],
  version: '0.1.0',
  author: 'house',
  file: 'src/tools/seed/eth-price.ts',

  run(ctx, set) {
    const { kit } = ctx
    let lastLoud = -1

    poll(ctx, 5_000, async () => {
      const e = await kit.pools.get<EthNow>(ETH_NOW, 4_000)
      if (!(e.price > 0)) return
      const h1 = e.change1hPct ?? 0
      const h24 = e.change24hPct
      const day = h24 === null ? '' : `, ${h24 >= 0 ? 'up' : 'down'} ${fmtPct(Math.abs(h24), 2)} in 24 h`
      set({
        at: e.at,
        value: '$' + fmtPrice(e.price),
        dir: dirOf(h1),
        label: 'ETH on Robinhood Chain',
        answer: `ETH is $${fmtPrice(e.price)} on Robinhood Chain${day}.`,
        subject: ETH,
        stats: [
          { label: '1 h', value: fmtPct(h1, 2, true), dir: dirOf(h1) },
          ...(h24 === null ? [] : [{ label: '24 h', value: fmtPct(h24, 2, true), dir: dirOf(h24) }]),
          { label: 'Swapped in 1 h', value: fmtUsd(e.volume1hUsd) },
        ],
        series: e.history.map(([t, v]) => ({ t, v })),
      })
      const slot = Math.floor(e.at / 600_000)
      if (Math.abs(h1) >= LOUD_PCT && slot !== lastLoud) {
        lastLoud = slot
        ctx.emit({
          id: `eth-move:${slot}`,
          kind: 'extreme',
          at: e.at,
          text: `ETH moved ${fmtPct(h1, 1, true)} in an hour on Robinhood Chain, to $${fmtPrice(e.price)}.`,
          value: fmtPct(h1, 1, true),
          dir: dirOf(h1),
          subject: ETH,
        })
      }
    })

    return () => {}
  },
}

export default tool
