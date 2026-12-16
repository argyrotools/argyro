import { isShowable } from '../../config.ts'
import type { ToolDef } from '../../contracts.ts'
import { fmtNum, fmtPct } from '../../ui/format.ts'
import { closestToGraduating, count, hidden, logoOf, NotFound, poll, short, type CardPage, type LaunchCard } from '../lib.ts'

// Is one Robinhood Chain launch healthy, or farmed? Four checks, 25 points each, every one shown with its real value:
// unique buyers in the last hour, how much the top 10 wallets hold, how many tokens the creator launched, and how
// much of the recent selling came from one wallet.

const HOUR_MS = 3_600_000

interface Holders { count: number; top10Pct: number; inPoolPct: number; creatorPct: number }
interface Trades { trades: { at: number; trader: string; isBuy: boolean; eth: number }[] }

const tool: ToolDef = {
  slug: 'launch-check',
  name: 'Launch check',
  ask: 'Is this launch healthy, or farmed?',
  summary: 'A score from buyers, holder spread and the creator’s record, with every check shown.',
  sources: ['launches'],
  calls: [
    { source: 'launches', call: 'GET /api/tokens/{t}', everyMs: 15_000 },
    { source: 'launches', call: 'GET /api/tokens/{t}/holders?limit=20', everyMs: 15_000 },
    { source: 'launches', call: 'GET /api/tokens/{t}/trades?limit=200', everyMs: 15_000 },
    { source: 'launches', call: 'GET /api/wallets/{creator}/launches?limit=1', everyMs: 600_000 },
    { source: 'launches', call: 'GET /api/tokens?stage=graduating&sort=progress&limit=24' }, // the default token
    { source: 'launches', call: 'GET /api/tokens?stage=new&sort=progress&limit=12' },
  ],
  readout: 'ring',
  cadenceMs: 15_000,
  keywords: ['check', 'healthy', 'health', 'farm', 'farmed', 'rug', 'safe', 'top-heavy', 'creator', 'launch',
    'scan', 'audit', 'address', 'token'],
  coins: [],
  needs: 'token',
  version: '0.1.0',
  author: 'house',
  file: 'src/tools/seed/launch-check.ts',

  // With no token given: the launch closest to graduating.
  defaultInput: (kit) => closestToGraduating(kit),

  run(ctx, set) {
    const { kit, input } = ctx
    if (!input) return () => {}

    poll(ctx, 15_000, async () => {
      const token = await kit.launches.get<LaunchCard>(`/api/tokens/${input}`, 3_000)
      if (!isShowable(token)) {
        hidden(ctx, 1)
        throw new NotFound()
      }
      const [holders, recent, creator] = await Promise.all([
        kit.launches.get<Holders>(`/api/tokens/${input}/holders?limit=20`, 10_000),
        kit.launches.get<Trades>(`/api/tokens/${input}/trades?limit=200`, 10_000),
        kit.launches.get<CardPage>(`/api/wallets/${token.creator}/launches?limit=1`, 600_000),
      ])
      const now = Date.now()
      const buyers = new Set(recent.trades.filter((t) => t.isBuy && t.at >= now - HOUR_MS).map((t) => t.trader)).size
      const bySeller = new Map<string, number>()
      for (const t of recent.trades) if (!t.isBuy) bySeller.set(t.trader, (bySeller.get(t.trader) ?? 0) + t.eth)
      const sold = [...bySeller.values()].reduce((s, v) => s + v, 0)
      const largest = sold > 0 ? (Math.max(...bySeller.values()) / sold) * 100 : 0

      const checks = [
        { name: 'Unique buyers in 1 h', now: count(buyers), rule: '25 or more', pass: buyers >= 25 },
        { name: 'Top 10 hold', now: fmtPct(holders.top10Pct), rule: '35% or less', pass: holders.top10Pct <= 35 },
        { name: 'Creator launches', now: fmtNum(creator.total), rule: '3 or fewer', pass: creator.total <= 3 },
        { name: 'Largest seller', now: sold > 0 ? fmtPct(largest) + ' of sells' : 'no sells', rule: '20% of sells or less', pass: largest <= 20 },
      ]
      const passed = checks.filter((c) => c.pass).length
      const score = passed * 25
      const verdict = score >= 70 ? 'looks healthy' : score >= 40 ? 'is mixed' : 'looks farmed'

      set({
        at: now,
        value: `${score}/100`,
        label: `${short(token.symbol)} health`,
        answer: `${token.symbol} ${verdict}: ${passed} of 4 checks pass.`,
        subject: { symbol: token.symbol, logo: logoOf(token), address: token.address },
        ring: { value: score, max: 100 },
        stats: [
          { label: 'Checks passed', value: `${passed} of 4` },
          { label: checks[0].name, value: checks[0].now },
          { label: checks[1].name, value: checks[1].now },
          { label: checks[2].name, value: checks[2].now },
        ],
        columns: ['Check', 'Now', 'Passes at', 'Result'],
        rows: checks.map((c) => ({ cells: [c.name, c.now, c.rule, c.pass ? 'Pass' : 'Fail'], dir: c.pass ? 'up' : 'down' })),
      })
    })

    return () => {}
  },
}

export default tool
