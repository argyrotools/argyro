import { isShowable } from '../../config.ts'
import type { ToolDef } from '../../contracts.ts'
import { fmtPct, fmtUsd } from '../../ui/format.ts'
import { hidden, link, logoOf, poll, short, type CardPage, type LaunchCard } from '../lib.ts'

// The launches on Robinhood Chain whose creators earned the most in fees over the last 24 h. Every trade pays the
// creator a fee each launch sets for itself (1% to 3% seen); the chain records it on the trade, and the indexer adds
// up the last 24 h per launch.

const rate = ({ creatorFeeBps: b }: LaunchCard) => (b ? fmtPct(b / 100, b % 100 === 0 ? 0 : b % 10 === 0 ? 1 : 2) : '')

const tool: ToolDef = {
  slug: 'creator-fees',
  name: 'Creator fees',
  ask: 'Which launches made their creators the most fees in the last 24 h?',
  summary: 'The launches whose creators earned the most in trading fees over 24 h, with each one’s fee rate.',
  sources: ['launches'],
  calls: [{ source: 'launches', call: 'GET /api/tokens?sort=fees&limit=20', everyMs: 30_000 }],
  readout: 'bars',
  cadenceMs: 30_000,
  keywords: ['creator', 'creators', 'fees', 'fee', 'earned', 'earn', 'earnings', 'revenue', 'income', 'dev', 'devs',
    'launches', 'tax', 'most'],
  coins: ['ETH'],
  version: '0.1.1',
  author: 'house',
  file: 'src/tools/seed/creator-fees.ts',

  run(ctx, set) {
    const { kit } = ctx

    poll(ctx, 30_000, async () => {
      const page = await kit.launches.get<CardPage>('/api/tokens?sort=fees&limit=20', 20_000)
      const shown = page.tokens.filter((c) => isShowable(c))
      hidden(ctx, page.tokens.length - shown.length)
      const top = shown.filter((c) => c.creatorFees24hUsd > 0).slice(0, 10)
      if (!top.length) return
      const lead = top[0]
      const total = top.reduce((s, c) => s + c.creatorFees24hUsd, 0)
      // anyone can launch under a symbol already taken: two GAPEs get the start of their address to tell them apart
      const twins = new Set(top.map((c) => c.symbol).filter((s, i, all) => all.indexOf(s) !== i))
      set({
        at: Math.max(...top.map((c) => c.lastTradeAt ?? 0)),
        value: fmtUsd(lead.creatorFees24hUsd),
        dir: 'up',
        label: 'top creator, last 24 h',
        answer: `${short(lead.symbol, 16)}'s creator made ${fmtUsd(lead.creatorFees24hUsd)} in fees in 24 h, ${rate(lead) || 'their cut'} of each trade.`,
        subject: { symbol: lead.symbol, logo: logoOf(lead), address: lead.address },
        stats: [
          { label: `Top ${top.length} together`, value: fmtUsd(total) },
          { label: 'Fee rate', value: rate(lead) || 'unknown' },
          { label: 'Volume, 24 h', value: fmtUsd(lead.volume24hUsd) },
        ],
        bars: top.map((c) => ({
          label: twins.has(c.symbol) ? `${short(c.symbol, 8)} ${c.address.slice(0, 6)}` : short(c.symbol),
          value: c.creatorFees24hUsd,
          display: fmtUsd(c.creatorFees24hUsd),
          logo: logoOf(c),
          href: link.check(c.address),
        })),
      })
    })

    return () => {}
  },
}

export default tool
