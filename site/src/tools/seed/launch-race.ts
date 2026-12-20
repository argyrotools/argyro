import { isShowable } from '../../config.ts'
import type { ToolDef } from '../../contracts.ts'
import { fmtNum, fmtUsd, fmtUtc } from '../../ui/format.ts'
import { count, hidden, link, logoOf, poll, short, type CardPage, type LaunchCard, type Row } from '../lib.ts'

// The last hour's Robinhood Chain launches ranked by unique buyers, with creators who launch in bulk ("farm" creators,
// 10 launches or more) flagged. Newest launches page by page until an hour back; quiet hours widen to 3 h.

const HOUR_MS = 3_600_000
const QUIET_MS = 3 * HOUR_MS
const TOP = 6
const FARM_AT = 10 // launches by one creator
const NOTED_AT = 10 // buyers in the first hour that put a launch in the feed
const QUIET_AT = 3 // a quiet hour: no launch in it has this many buyers
const launchCount = (n: number) => (n === 1 ? '1 launch' : `${fmtNum(n)} launches`)
const buyers = (n: number) => `${fmtNum(n)} buyer${n === 1 ? '' : 's'}`

const tool: ToolDef = {
  slug: 'launch-race',
  name: 'Launch race',
  ask: 'Which launches from the last hour are pulling real buyers?',
  summary: 'The last hour’s launches ranked by unique buyers, with farm creators flagged.',
  sources: ['launches'],
  calls: [
    { source: 'launches', call: 'GET /api/tokens?sort=new&limit=100&page=1..3', everyMs: 15_000 },
    { source: 'launches', call: 'GET /api/wallets/{creator}/launches?limit=1', everyMs: 600_000 },
  ],
  readout: 'bars',
  cadenceMs: 15_000,
  keywords: ['launch', 'launches', 'new', 'fresh', 'buyers', 'real', 'piling', 'hour', 'farm', 'race', 'hot', 'trending', 'early'],
  coins: ['ETH'],
  version: '0.1.0',
  author: 'house',
  file: 'src/tools/seed/launch-race.ts',

  run(ctx, set) {
    const { kit } = ctx
    const launches = new Map<string, number>() // creator -> how many tokens it launched
    let leader: string | undefined

    poll(ctx, 15_000, async () => {
      const now = Date.now()
      const cards: LaunchCard[] = []
      const pageUntil = async (since: number) => {
        for (let page = cards.length / 100 + 1; page <= 3; page++) {
          if (cards.length && cards.at(-1)!.launchedAt < since) return
          const res = await kit.launches.get<CardPage>(`/api/tokens?sort=new&limit=100&page=${page}`, 5_000)
          cards.push(...res.tokens)
          if (res.tokens.length < 100) return
        }
      }
      await pageUntil(now - HOUR_MS)
      const shown = cards.filter((c) => isShowable(c))
      hidden(ctx, cards.length - shown.length)

      let span = HOUR_MS
      let field = shown.filter((c) => c.launchedAt >= now - span)
      if (!field.some((c) => c.buyers1h >= QUIET_AT)) {
        span = QUIET_MS
        await pageUntil(now - span)
        field = cards.filter((c) => isShowable(c) && c.launchedAt >= now - span)
      }
      const ranked = field.slice().sort((a, b) => b.buyers1h - a.buyers1h || b.volume1hUsd - a.volume1hUsd)
      const top = ranked.slice(0, TOP)
      const lead = top[0]
      if (!lead) return

      // Creator records, cached 10 minutes; at most 10 new creators a refresh.
      const unknown = [...new Set(top.map((c) => c.creator))].filter((w) => !launches.has(w)).slice(0, 10)
      await Promise.allSettled(unknown.map(async (w) => {
        const res = await kit.launches.get<CardPage>(`/api/wallets/${w}/launches?limit=1`, 600_000)
        launches.set(w, res.total)
      }))
      const farm = (c: LaunchCard) => (launches.get(c.creator) ?? 0) >= FARM_AT
      const k = launches.get(lead.creator)
      const window = span === HOUR_MS ? 'the last hour' : 'the last 3 h'

      set({
        at: now,
        value: buyers(lead.buyers1h),
        label: `${short(lead.symbol)} leads ${span === HOUR_MS ? 'the hour' : 'the last 3 h'}`,
        answer: farm(lead)
          ? `${lead.symbol} leads ${window} with ${buyers(lead.buyers1h)}, from a creator with ${launchCount(k ?? 0)}.`
          : `${lead.symbol} leads ${window} with ${buyers(lead.buyers1h)} and ${fmtUsd(lead.volume1hUsd)} traded.`,
        subject: { symbol: lead.symbol, logo: logoOf(lead), address: lead.address },
        stats: [
          { label: 'Launches in 1 h', value: count(shown.filter((c) => c.launchedAt >= now - HOUR_MS).length) },
          { label: 'With 10+ buyers', value: count(field.filter((c) => c.buyers1h >= 10).length) },
          { label: 'Farm creators', value: count(new Set(top.filter(farm).map((c) => c.creator)).size) },
        ],
        // copycats share a ticker (three WHOSRIGHT in one hour, 19 Dec): a repeated name gets its address start
        bars: top.map((c) => ({ label: top.filter((o) => o.symbol === c.symbol).length > 1 ? `${short(c.symbol)} ${c.address.slice(0, 6)}` : short(c.symbol), value: c.buyers1h, display: buyers(c.buyers1h), logo: logoOf(c), href: link.check(c.address) })),
        columns: ['Token', 'Buyers', 'Traded, 1 h', 'Launched', 'Creator'],
        rows: top.map((c): Row => {
          const n = launches.get(c.creator)
          return {
            logo: logoOf(c),
            cells: [short(c.symbol), fmtNum(c.buyers1h), fmtUsd(c.volume1hUsd), fmtUtc(c.launchedAt, false) + ' UTC', n === undefined ? '' : launchCount(n) + (farm(c) ? ', farm' : '')],
            href: link.check(c.address),
            dim: farm(c),
          }
        }),
      })

      if (leader && leader !== lead.address) {
        ctx.emit({
          id: `leader:${lead.address}:${Math.floor(now / 60_000)}`,
          kind: 'launch',
          at: now,
          text: `New leader: ${lead.symbol}, ${buyers(lead.buyers1h)} in the last hour.`,
          value: buyers(lead.buyers1h),
          subject: { symbol: lead.symbol, logo: logoOf(lead), address: lead.address },
          href: link.rhAddress(lead.address),
        })
      }
      leader = lead.address

      for (const c of shown) {
        if (c.launchedAt < now - HOUR_MS || c.buyers1h < NOTED_AT) continue
        ctx.emit({
          id: `launch:${c.address}`,
          kind: 'launch',
          at: c.launchedAt,
          // Only launches under an hour old get here, so the span is the minutes it has been live.
          text: `${c.symbol} launched and drew ${buyers(c.buyers1h)} in its first ${Math.max(1, Math.ceil((now - c.launchedAt) / 60_000))} min.`,
          value: buyers(c.buyers1h),
          subject: { symbol: c.symbol, logo: logoOf(c), address: c.address },
          href: link.rhAddress(c.address),
        })
      }
    })

    return () => {}
  },
}

export default tool
