import { Link } from 'react-router-dom'
import { FEED_PREVIEW as COPY } from '../content/copy.ts'
import { fill, fmtUtc } from '../ui/format.ts'
import { Icon } from '../ui/icons.tsx'
import { Logo } from '../ui/Logo.tsx'
import { feedSince, useFeed } from './feed.ts'
import { EventRow, KindGlyph, Num, Updated } from './parts.tsx'
import { Readout } from './Readout.tsx'
import { getTool } from './registry.ts'
import { useKeepRunning, useTool } from './runtime.ts'
import './tools.css'

// /tools section: the latest events from every tool, and a "Right now" rail of three live readings.

// The tools that post to the feed. They keep running while this section is on the page.
const FEED_TOOLS = ['launch-race', 'graduation-watch', 'launch-flow', 'eth-price', 'creator-fees', 'swap-cost',
  'big-prints', 'eth-flow', 'eth-depth'] as const

function NowPanel({ slug }: { slug: string }) {
  const def = getTool(slug)
  const state = useTool(slug)
  if (!def) return null
  const r = state.status === 'standby' ? undefined : state.reading
  return (
    <Link to={'/t/' + slug} className={'panel tool-now-panel is-' + state.status}>
      <span className="tool-now-head">
        <KindGlyph kind={def.readout} />
        <span className="tool-now-name">{def.name}</span>
        <Updated state={state} />
      </span>
      <span className="tool-now-body">
        {r?.subject && <Logo srcs={[r.subject.logo]} symbol={r.subject.symbol} size={32} />}
        <span className="tool-now-nums">
          {r && <Num value={r.value} dir={r.dir} className="tool-now-value" />}
          {r && <span className="tool-now-label">{r.label}</span>}
        </span>
        {def.readout === 'ring' && <Readout kind="ring" reading={r} variant="card" width={56} height={56} />}
      </span>
      <span className="tool-now-answer">{r ? r.answer : def.summary}</span>
    </Link>
  )
}

export default function FeedPreview() {
  useKeepRunning(FEED_TOOLS)
  const events = useFeed({ limit: 12 })
  return (
    <section id={COPY.id} className="section tool-feed-preview">
      <div className="container">
        <div className="section-head">
          <h2>{COPY.title}</h2>
          <p>{COPY.sub}</p>
        </div>
        <div className="tool-feed-grid">
          <div className="panel tool-feed-list">
            <ol className="tool-events is-preview" aria-live="off">
              {events.map((e) => (
                <EventRow key={e.id} e={e} />
              ))}
            </ol>
            <div className="tool-feed-foot">
              <span className="meta num">{fill(COPY.since, { time: fmtUtc(feedSince, false) })}</span>
              <Link to="/feed" className="btn btn-ghost">
                {COPY.more}
                <Icon name="arrow-right" size={16} />
              </Link>
            </div>
          </div>
          <aside className="tool-now" aria-label={COPY.now}>
            <h3 className="tool-now-title">{COPY.now}</h3>
            <NowPanel slug="big-prints" />
            <NowPanel slug="graduation-watch" />
            <NowPanel slug="creator-fees" />
          </aside>
        </div>
      </div>
    </section>
  )
}
