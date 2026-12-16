import type { ToolDef } from '../../contracts.ts'
import { fmtNum, fmtPrice, fmtUsd } from '../../ui/format.ts'
import { ETH, ETH_NOW, poll, poolName, type EthNow } from '../lib.ts'

// How much money it takes to move ETH 1% on Robinhood Chain: the USDG a buyer spends to push the price 1% up, and
// the ETH (in USD) a seller dumps to push it 1% down, summed over the chain's busiest ETH pools, from each pool's
// live liquidity. The line is this page's own record of the buy side's share of the two, one point every 5 s.

const tool: ToolDef = {
  slug: 'eth-depth',
  name: 'ETH depth',
  ask: 'How much money does it take to move ETH 1% on Robinhood Chain?',
  summary: 'The USDG it takes to push ETH 1% up or down in the chain’s ETH pools, pool by pool.',
  sources: ['pools'],
  calls: [{ source: 'pools', call: 'GET ' + ETH_NOW, everyMs: 5_000 }],
  readout: 'band',
  cadenceMs: 5_000,
  keywords: ['depth', 'liquidity', 'pool', 'pools', 'move', 'slippage', 'impact', 'thin', 'deep', 'usdg', 'buy',
    'sell', 'eth', 'walls'],
  coins: ['ETH'],
  version: '0.1.1',
  author: 'house',
  file: 'src/tools/seed/eth-depth.ts',

  run(ctx, set) {
    const { kit } = ctx
    const history: { t: number; v: number }[] = []

    poll(ctx, 5_000, async () => {
      const e = await kit.pools.get<EthNow>(ETH_NOW, 4_000)
      const up = e.depthUpUsd
      const down = e.depthDownUsd
      if (!(up + down > 0)) return
      const now = Date.now()
      history.push({ t: now, v: (up / (up + down)) * 100 })
      while (now - history[0].t > 900_000) history.shift()
      const live = e.pools.filter((p) => p.depthUpUsd > 0)
      set({
        at: e.at,
        value: fmtUsd(up),
        dir: 'flat',
        label: 'buys to move ETH up 1%',
        answer: `It takes ${fmtUsd(up)} of buying to lift ETH 1% on Robinhood Chain, ${fmtUsd(down)} of selling to sink it.`,
        subject: ETH,
        stats: [
          { label: 'Down 1%', value: fmtUsd(down) },
          { label: 'Pools', value: fmtNum(live.length) },
          { label: 'ETH price', value: '$' + fmtPrice(e.price) },
        ],
        band: { left: up, right: down, leftLabel: 'Buy to +1%', rightLabel: 'Sell to −1%' },
        series: history.slice(),
        columns: ['Pool', 'Price', 'Down 1%', 'Up 1%', 'Swaps, 1 h'],
        rows: live
          .sort((a, b) => b.depthUpUsd - a.depthUpUsd)
          .map((p) => ({ cells: [poolName(p), p.price ? fmtPrice(p.price) : '', fmtUsd(p.depthDownUsd), fmtUsd(p.depthUpUsd), fmtNum(p.swaps1h)] })),
      })
    })

    return () => {}
  },
}

export default tool
