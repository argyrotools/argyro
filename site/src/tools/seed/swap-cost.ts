import type { ToolDef } from '../../contracts.ts'
import { fmtNum, fmtUsd } from '../../ui/format.ts'
import { ETH, poll } from '../lib.ts'

// What a swap costs on Robinhood Chain right now: the chain's gas price times the gas real transactions used (the
// median of the latest swaps in ETH's pools and of the latest launch buys), in USD at ETH's price on the chain. The
// line is the gas price, one point a minute, drawn from zero so a steady price reads as steady.

type Cost = { gas: number; eth: number; usd: number }
type Gas = { at: number; gwei: number; ethUsd: number; swap: Cost; launchBuy: Cost; transfer: Cost; history: [number, number][] }

const usd = (n: number) => (n > 0 ? fmtUsd(n) : 'under $0.001')
const gwei = (n: number) => fmtNum(n, n < 0.1 ? 4 : 2) + ' gwei'

const tool: ToolDef = {
  slug: 'swap-cost',
  name: 'Swap cost',
  ask: 'What does a swap cost in gas on Robinhood Chain right now?',
  summary: 'Gas for one ETH swap, a launch buy and a plain transfer, in USD, from the chain’s latest transactions.',
  sources: ['pools'],
  calls: [{ source: 'pools', call: 'GET /api/gas', everyMs: 30_000 }],
  readout: 'step',
  cadenceMs: 30_000,
  keywords: ['gas', 'cost', 'costs', 'swap', 'cheap', 'expensive', 'gwei', 'transaction', 'transactions', 'tx',
    'network', 'transfer', 'pay'],
  coins: ['ETH'],
  version: '0.1.1',
  author: 'house',
  file: 'src/tools/seed/swap-cost.ts',

  run(ctx, set) {
    const { kit } = ctx

    poll(ctx, 30_000, async () => {
      const g = await kit.pools.get<Gas>('/api/gas', 20_000)
      if (!(g.gwei > 0) || !(g.swap.gas > 0)) return
      set({
        at: g.at,
        value: usd(g.swap.usd),
        dir: 'flat',
        label: 'gas for one ETH swap',
        unit: 'a swap',
        answer: `One ETH swap costs about ${usd(g.swap.usd)} in gas on Robinhood Chain right now.`,
        subject: ETH,
        stats: [
          { label: 'Launch buy', value: usd(g.launchBuy.usd) },
          { label: 'Transfer', value: usd(g.transfer.usd) },
          { label: 'Gas price', value: gwei(g.gwei) },
        ],
        series: g.history.length > 1 ? g.history.map(([t, v]) => ({ t, v })) : undefined,
        zero: true,
      })
    })

    return () => {}
  },
}

export default tool
