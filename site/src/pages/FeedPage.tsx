import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { SITE } from '../config.ts'
import { CHANGELOG, FEED_PAGE, HERO, SOON, TRACE } from '../content/copy.ts'
import { fill, fmtCadence, fmtNum, fmtUtc } from '../ui/format.ts'
import { feedSince, useFeed } from '../tools/feed.ts'
import { EventRow, KindGlyph, useTitle } from '../tools/parts.tsx'
import { SHELF, getTool } from '../tools/registry.ts'
import { useTool } from '../tools/runtime.ts'
import '../tools/tools.css'

// /feed: everything the tools catch, newest first, with the tools running behind it.

const SETTLE_MS = 4_000 // an empty list only says so once the tools have had time to answer

function Running({ slug }: { slug: string }) {
  const def = getTool(slug)
  const state = useTool(slug)
  if (!def) return null
  const r = state.reading
  return (
    <li className="tool-running-row">
      <KindGlyph kind={def.readout} />
      <Link to={'/t/' + slug} className="tool-running-name">{def.name}</Link>
      <span className="tool-running-status">
        {state.status === 'live' && <span className="pill pill-live">{SOON.live}</span>}
        {state.status === 'stale' && r && <span className="pill pill-stale num">{fill(HERO.plateStale, { time: fmtUtc(r.at, false) })}</span>}
      </span>
      <span className="num tool-running-ticks"
        title={r ? fill(TRACE.detail.live, { cadence: fmtCadence(def.cadenceMs), time: fmtUtc(r.at), ticks: fmtNum(state.ticks) }) : undefined}>
        {state.ticks > 0 ? fmtNum(state.ticks) : ''}
      </span>
    </li>
  )
}

export default function FeedPage() {
  const [key, setKey] = useState<string>(FEED_PAGE.filters[0].key)
  const filter = FEED_PAGE.filters.find((f) => f.key === key) ?? FEED_PAGE.filters[0]
  const events = useFeed({ limit: 300, slugs: filter.slugs })
  const [settled, setSettled] = useState(() => Date.now() - feedSince > SETTLE_MS)
  useEffect(() => {
    if (settled) return
    const t = setTimeout(() => {
      setSettled(true)
    }, SETTLE_MS)
    return () => {
      clearTimeout(t)
    }
  }, [settled])
  useTitle(`${SITE.name}: ${FEED_PAGE.title}`)

  return (
    <main className="tool-page tool-feed-page">
      <div className="container">
        <header className="tool-page-head">
          <h1>{FEED_PAGE.title}</h1>
          <p className="tool-lead">{FEED_PAGE.sub}</p>
        </header>
        <div className="tool-filters" role="group" aria-label={FEED_PAGE.title}>
          {FEED_PAGE.filters.map((f) => (
            <button key={f.key} type="button" className="chip" aria-pressed={f.key === key} onClick={() => setKey(f.key)}>
              {f.label}
            </button>
          ))}
        </div>
        <div className="tool-page-grid">
          <div className="panel tool-feed-list">
            {events.length > 0 || !settled ? (
              <ol className="tool-events">
                {events.map((e) => (
                  <EventRow key={e.id} e={e} />
                ))}
              </ol>
            ) : (
              <p className="tool-empty">{fill(FEED_PAGE.empty, { time: fmtUtc(feedSince, false) })}</p>
            )}
          </div>
          <aside className="tool-page-side">
            <div className="panel tool-running">
              <h2 className="tool-panel-title">{FEED_PAGE.running}</h2>
              <ul>
                {SHELF.map((t) => (
                  <Running key={t.slug} slug={t.slug} />
                ))}
              </ul>
            </div>
            {CHANGELOG.length > 0 && (
              <div className="panel tool-changelog">
                <h2 className="tool-panel-title">{FEED_PAGE.changelog}</h2>
                <ul>
                  {CHANGELOG.map((c) => (
                    <li key={c.date + c.text}>
                      <span className="num meta">{c.date}</span>
                      <span>{c.text}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </aside>
        </div>
      </div>
    </main>
  )
}
