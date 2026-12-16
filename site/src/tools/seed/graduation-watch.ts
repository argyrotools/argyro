import { isShowable } from '../../config.ts'
import type { ToolDef } from '../../contracts.ts'
import { fmtNum, fmtPct, fmtUtc, fmtUtcDate } from '../../ui/format.ts'
import { count, dayName, GRADUATING, hidden, link, logoOf, NEAR_GRADUATING, poll, short, type CardPage, type LaunchCard, type Row } from '../lib.ts'

// The Robinhood Chain launches nearest graduation, with their pace: the change in graduation progress per minute over the
// last six polls (one point = 1% of the way), and when they get there at that pace.

const KEEP = 6 // polls of history per token
const GRADUATED = '/api/tokens?sort=graduated&limit=5'
const STILL = 0.01 // points a minute that count as holding still
const DAY = 86_400_000

// A time from before today (UTC) carries its day, or its date once it is a week old.
const when = (ms: number, now: number) =>
  ms >= now - (now % DAY) ? fmtUtc(ms, false) : now - ms < 6 * DAY ? `${dayName(ms).slice(0, 3)} ${fmtUtc(ms, false)}` : fmtUtcDate(ms)

const tool: ToolDef = {
  slug: 'graduation-watch',
  name: 'Graduation watch',
  ask: 'Which tokens are closest to graduating, and how fast?',
  summary: 'Tokens nearest graduation, with their pace and when they get there at this pace.',
  sources: ['launches'],
  calls: [
    { source: 'launches', call: 'GET /api/tokens?stage=graduating&sort=progress&limit=24', everyMs: 10_000 },
    { source: 'launches', call: 'GET /api/tokens?stage=new&sort=progress&limit=12', everyMs: 10_000 },
    { source: 'launches', call: 'GET ' + GRADUATED, everyMs: 30_000 },
  ],
  readout: 'ring',
  cadenceMs: 10_000,
  keywords: ['graduate', 'graduating', 'graduation', 'graduations', 'today', 'closest', 'progress', 'almost', 'eta', 'fast', 'pace', 'near', 'bonding'],
  coins: ['ETH'],
  version: '0.1.0',
  author: 'house',
  file: 'src/tools/seed/graduation-watch.ts',

  run(ctx, set) {
    const { kit } = ctx
    const seen = new Map<string, { t: number; bps: number }[]>()
    let graduated: LaunchCard[] | undefined

    // Points (1% of the way) gained a minute over the kept polls; undefined until there are two.
    const pace = (c: LaunchCard) => {
      const h = seen.get(c.address)
      if (!h || h.length < 2) return undefined
      const a = h[0]
      const b = h.at(-1)!
      return (b.bps - a.bps) / 100 / ((b.t - a.t) / 60_000)
    }
    const paceText = (p: number) => (Math.abs(p) < STILL ? 'holding still' : `${fmtNum(p, 2, true)} pts/min`)

    poll(ctx, 10_000, async () => {
      const [grad, near, done] = await Promise.all([
        kit.launches.get<CardPage>(GRADUATING, 10_000),
        kit.launches.get<CardPage>(NEAR_GRADUATING, 10_000),
        // The last graduations: asked every 30 s (the cache answers the polls between); a failed read keeps the last.
        kit.launches.get<CardPage>(GRADUATED, 30_000).catch(() => undefined),
      ])
      if (done) {
        graduated = done.tokens.filter((c) => isShowable(c) && c.graduation.graduatedAt)
        for (const c of graduated) {
          ctx.emit({
            id: `graduated:${c.address}`,
            kind: 'graduation',
            at: c.graduation.graduatedAt!,
            text: `${c.symbol} graduated.`,
            subject: { symbol: c.symbol, logo: logoOf(c), address: c.address },
            href: link.rhAddress(c.address),
          })
        }
      }
      const all = [...grad.tokens, ...near.tokens].filter((c, i, list) => list.findIndex((x) => x.address === c.address) === i)
      const shown = all.filter((c) => isShowable(c))
      hidden(ctx, all.length - shown.length)
      const ranked = shown.filter((c) => c.graduation.progressBps < 10_000).sort((a, b) => b.graduation.progressBps - a.graduation.progressBps)
      const lead = ranked[0]
      if (!lead) return
      const now = Date.now()

      for (const c of ranked) {
        const h = seen.get(c.address) ?? []
        const prev = h.at(-1)?.bps
        h.push({ t: now, bps: c.graduation.progressBps })
        if (h.length > KEEP) h.shift()
        seen.set(c.address, h)
        if (prev !== undefined && prev < 7_500 && c.graduation.progressBps >= 7_500) {
          ctx.emit({
            id: `g75:${c.address}`,
            kind: 'graduation',
            at: now,
            text: `${c.symbol} crossed 75% toward graduation.`,
            value: fmtPct(c.graduation.progressBps / 100, 1),
            subject: { symbol: c.symbol, logo: logoOf(c), address: c.address },
            href: link.rhAddress(c.address),
          })
        }
      }

      const pct = fmtPct(lead.graduation.progressBps / 100, 1)
      const p = pace(lead)
      const last = graduated?.[0]
      // Graduated since 00:00 UTC; the list holds the last five, so five of today reads '5+'.
      const today = graduated?.filter((c) => c.graduation.graduatedAt! >= now - (now % DAY)).length
      set({
        at: now,
        value: pct,
        label: `${short(lead.symbol)} to graduation`,
        answer: p === undefined ? `${lead.symbol} is ${pct} of the way.`
          : p > STILL ? `${lead.symbol} is ${pct} of the way, gaining ${fmtNum(p, 2)} points a minute.`
          : p < -STILL ? `${lead.symbol} is ${pct} of the way, losing ${fmtNum(-p, 2)} points a minute.`
          : `${lead.symbol} is ${pct} of the way and holding still.`,
        subject: { symbol: lead.symbol, logo: logoOf(lead), address: lead.address },
        ring: { value: lead.graduation.progressBps / 10_000, max: 1 },
        stats: [
          ...(today === undefined ? [] : [{ label: 'Today', value: today ? `${today}${today === 5 ? '+' : ''} graduated` : 'none graduated' }]),
          ...(last ? [{ label: 'Last graduation', value: `${short(last.symbol)}, ${when(last.graduation.graduatedAt!, now)} UTC` }] : []),
          { label: 'Past halfway', value: count(ranked.filter((c) => c.graduation.progressBps >= 5_000).length) },
          ...(p === undefined ? [] : [{ label: 'Pace', value: paceText(p) }]),
        ],
        columns: ['Token', 'Progress', 'Pace', 'At this pace'],
        rows: ranked.slice(0, 12).map((c): Row => {
          const cp = pace(c)
          const left = 100 - c.graduation.progressBps / 100
          return {
            logo: logoOf(c),
            cells: [
              short(c.symbol),
              fmtPct(c.graduation.progressBps / 100, 1),
              cp === undefined ? '' : paceText(cp),
              cp === undefined ? '' : cp > STILL ? `about ${fmtNum(Math.ceil(left / cp))} min` : cp < -STILL ? 'falling back' : 'not moving',
            ],
            href: link.check(c.address),
          }
        }),
      })
    })

    return () => {}
  },
}

export default tool
