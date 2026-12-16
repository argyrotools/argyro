import { useEffect, useMemo, useState } from 'react'
import { DATA_KIT as COPY, HERO } from '../content/copy.ts'
import type { SourceId } from '../contracts.ts'
import { useSourceHealth } from '../data/health.ts'
import { TOOLS } from '../tools/registry.ts'
import { Logo } from '../ui/Logo.tsx'
import { Icon } from '../ui/icons.tsx'
import { fill, fmtAge, fmtNum, fmtPrice, fmtUsd, fmtUtc } from '../ui/format.ts'
import { Tick } from './bits.tsx'
import './sections.css'

// The kit's live line, filled with the time of the last update.
const UPDATED = 'Live, updated {time} UTC'
const STALE_MS = 15_000
const IDS: SourceId[] = ['robinhood', 'launches', 'pools']

const LOGOS: Record<SourceId, string> = {
  robinhood: '/logos/sources/robinhood-chain.svg',
  launches: '/logos/sources/robinhood-chain.svg', // launches are named by their chain, so they wear its mark
  pools: '/logos/coins/ETH.webp',
}

// One line per method a seed tool declares: 'GET /api/tokens', 'eth_blockNumber'. Arguments are dropped so the list
// reads as an allowlist.
function method(call: string) {
  const w = call.trim().split(/\s+/)
  if (w[0] === 'GET' || w[0] === 'POST') return w[0] + ' ' + (w[1] ?? '').split('?')[0]
  return w[0]
}

function declared(): Record<SourceId, string[]> {
  const out: Record<SourceId, string[]> = { robinhood: [], launches: [], pools: [] }
  for (const t of TOOLS) for (const c of t.calls) if (!out[c.source].includes(method(c.call))) out[c.source].push(method(c.call))
  return out
}

type Stat = { label: string; value?: string; money?: number }

export default function DataKit() {
  const h = useSourceHealth()
  const calls = useMemo(declared, [])
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 5_000)
    return () => {
      clearInterval(t)
    }
  }, [])
  const S = COPY.sources
  const { robinhood: el, launches: lp, pools: po } = h
  const n = (v: number | undefined, d = 0) => (v === undefined || !Number.isFinite(v) ? undefined : fmtNum(v, d))
  const usd = (v: number | undefined) => (v === undefined || !Number.isFinite(v) ? undefined : fmtUsd(v))

  return (
    <section id={COPY.id} className="section">
      <div className="container">
        <div className="section-head">
          <h2>{COPY.title}</h2>
          <p>{COPY.sub}</p>
        </div>
        <div className="sec-kit">
          <Source id="robinhood" name={S.robinhood.name} lead={S.robinhood.lead} at={el.at} now={now}
            stats={[
              { label: S.robinhood.stats.block, value: n(el.block) },
              { label: S.robinhood.stats.speed, value: n(el.blocksPerSec, 1) },
              { label: S.robinhood.stats.fee, value: el.baseFeeGwei === undefined ? undefined : fmtPrice(el.baseFeeGwei) + ' gwei' },
              { label: S.robinhood.stats.txs, value: n(el.txInBlock) },
            ]} />
          <Source id="launches" name={S.launches.name} lead={S.launches.lead} at={lp.at} now={now}
            stats={[
              { label: S.launches.stats.launched, value: n(lp.launched24h) },
              { label: S.launches.stats.swaps, value: n(lp.swaps24h) },
              { label: S.launches.stats.graduating, value: n(lp.graduating) },
              { label: S.launches.stats.delay, value: lp.lagSeconds === undefined ? undefined : fmtAge(lp.lagSeconds * 1000) },
            ]} />
          <Source id="pools" name={S.pools.name} lead={S.pools.lead} at={po.at} now={now}
            stats={[
              { label: S.pools.stats.eth, value: po.eth && fmtPrice(po.eth.price), money: po.eth?.price },
              { label: S.pools.stats.depth, value: usd(po.depthUsd) },
              { label: S.pools.stats.swaps, value: n(po.swaps1h) },
              { label: S.pools.stats.swap, value: usd(po.swapUsd) },
            ]} />
        </div>

        {/* One allowlist for the three sources, flowed into balanced columns: the lists differ a lot in length
            (the launches have the most calls), so per-panel lists would leave one panel half empty. */}
        <div className="sec-kit-allow">
          <h3 className="sec-col-title">{COPY.calls}</h3>
          <div className="panel sec-kit-calls">
            {IDS.map((id) => calls[id].length > 0 && (
              <div key={id} className="sec-kit-group">
                <p className="meta sec-kit-group-head">
                  <Logo srcs={[LOGOS[id]]} symbol={S[id].name} size={16} />
                  {S[id].name}
                </p>
                <ul className="mono">
                  {calls[id].map((c) => (
                    <li key={c}>
                      <span>{c}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>

        <div className="sec-rules">
          <h3 className="sec-col-title">{COPY.rulesTitle}</h3>
          <ul>
            {COPY.rules.map((r) => (
              <li key={r}>
                <Icon name="check" size={16} />
                <span>{r}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}

function Source({ id, name, lead, stats, at, now }: {
  id: SourceId
  name: string
  lead: string
  stats: Stat[]
  at?: number
  now: number
}) {
  const stale = at !== undefined && now - at > STALE_MS
  return (
    <article className="panel sec-kit-src" aria-labelledby={'sec-kit-' + id}>
      <header className="sec-kit-head">
        <Logo srcs={[LOGOS[id]]} symbol={name} size={28} />
        <div>
          <h3 id={'sec-kit-' + id}>{name}</h3>
          <p>{lead}</p>
        </div>
      </header>
      <dl className="sec-kit-stats">
        {stats.map((s) => (
          <div key={s.label} className="sec-kit-stat">
            <dt className="meta">{s.label}</dt>
            <dd>{s.value !== undefined && <Tick value={s.value} money={s.money} />}</dd>
          </div>
        ))}
      </dl>
      <p className="sec-kit-status meta" data-stale={stale || undefined}>
        {at !== undefined && (
          <>
            <span className="bead" aria-hidden="true" />
            {stale ? fill(HERO.plateStale, { time: fmtUtc(at, false) }) : fill(UPDATED, { time: fmtUtc(at) })}
          </>
        )}
      </p>
    </article>
  )
}
