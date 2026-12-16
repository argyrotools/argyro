import { isShowable } from '../../config.ts'
import type { ToolDef } from '../../contracts.ts'
import { fmtNum, fmtPct, shortAddr } from '../../ui/format.ts'
import { closestToGraduating, hidden, link, logoOf, NotFound, poll, short, type LaunchCard } from '../lib.ts'

// Who holds one Robinhood Chain launch: the top 10 wallets, the creator, the pool and everyone else, as shares of the
// supply as the launch data gives them. Derived from launch-check, which reads the same holder list.

interface Holders {
  holders: { address: string; pct: number; isCreator: boolean }[]
  count: number
  top10Pct: number
  inPoolPct: number
  creatorPct: number
}

const tool: ToolDef = {
  slug: 'top-holders',
  name: 'Top holders',
  ask: 'How much of this token do the top 10 wallets hold?',
  summary: 'Who holds the supply: the top 10, the creator, the pool and everyone else.',
  sources: ['launches'],
  calls: [
    { source: 'launches', call: 'GET /api/tokens/{t}/holders?limit=20', everyMs: 30_000 },
    { source: 'launches', call: 'GET /api/tokens/{t}', everyMs: 30_000 },
    { source: 'launches', call: 'GET /api/tokens?stage=graduating&sort=progress&limit=24' }, // the default token
    { source: 'launches', call: 'GET /api/tokens?stage=new&sort=progress&limit=12' },
  ],
  readout: 'stack',
  cadenceMs: 30_000,
  keywords: ['holders', 'top', 'most', 'biggest', 'wallets', 'whales', 'concentration', 'distribution', 'supply', 'hold', 'own', 'owns', 'owner', 'owners', 'top 10', 'spread'],
  coins: [],
  needs: 'token',
  parent: 'launch-check',
  version: '0.1.1',
  author: 'house',
  file: 'src/tools/seed/top-holders.ts',

  // With no token given: the launch closest to graduating.
  defaultInput: (kit) => closestToGraduating(kit),

  run(ctx, set) {
    const { kit, input } = ctx
    if (!input) return () => {}

    poll(ctx, 30_000, async () => {
      const token = await kit.launches.get<LaunchCard>(`/api/tokens/${input}`, 3_000)
      if (!isShowable(token)) {
        hidden(ctx, 1)
        throw new NotFound()
      }
      const h = await kit.launches.get<Holders>(`/api/tokens/${input}/holders?limit=20`, 10_000)
      const top = h.holders.slice(0, 10)
      const creatorInTop = top.some((x) => x.isCreator)
      const top10 = h.top10Pct - (creatorInTop ? h.creatorPct : 0) // the creator gets its own segment
      const rest = Math.max(0, 100 - top10 - h.creatorPct - h.inPoolPct)

      set({
        at: Date.now(),
        value: fmtPct(h.top10Pct),
        label: `top 10 wallets, ${short(token.symbol)}`,
        answer: `The top 10 wallets hold ${fmtPct(h.top10Pct)} of ${token.symbol}. The creator holds ${h.creatorPct > 0 ? fmtPct(h.creatorPct) : 'none of it'}.`,
        subject: { symbol: token.symbol, logo: logoOf(token), address: token.address },
        stats: [
          { label: 'Holders', value: fmtNum(h.count) },
          { label: 'Creator', value: h.creatorPct > 0 ? fmtPct(h.creatorPct) : 'none' },
          { label: 'In the pool', value: h.inPoolPct > 0 ? fmtPct(h.inPoolPct) : 'none' },
        ],
        stack: [
          { label: creatorInTop ? 'Rest of the top 10' : 'Top 10', pct: top10 }, // so the parts add up to the headline
          { label: 'Creator', pct: h.creatorPct },
          { label: 'In the pool', pct: h.inPoolPct },
          { label: 'Everyone else', pct: rest },
        ],
        columns: ['#', 'Wallet', 'Share'],
        rows: top.map((x, i) => ({
          cells: [String(i + 1), shortAddr(x.address) + (x.isCreator ? ', creator' : ''), fmtPct(x.pct, 2)],
          href: link.rhAddress(x.address),
        })),
      })
    })

    return () => {}
  },
}

export default tool
