import { useState } from 'react'
import { Link } from 'react-router-dom'
import { SHELF as COPY } from '../content/copy.ts'
import type { SourceId, ToolMeta } from '../contracts.ts'
import { fill, fmtCadence } from '../ui/format.ts'
import { KindGlyph, Num, SourceLogos, trouble, Updated } from './parts.tsx'
import { Readout } from './Readout.tsx'
import { SHELF } from './registry.ts'
import { useTool } from './runtime.ts'
import './tools.css'

// /tools section: every tool on the shelf, running. Rows at 1280 and up, cards below.

type Filter = 'all' | Extract<SourceId, 'launches' | 'pools'>
const FILTERS: Filter[] = ['all', 'launches', 'pools']
// 'launches' also holds the chain-wide tools (its blocks), so the two filters add up to All.
const inFilter = (t: ToolMeta, f: Filter) =>
  f === 'all' || t.sources.includes(f) || (f === 'launches' && t.sources.includes('robinhood'))

function ShelfRow({ tool }: { tool: ToolMeta }) {
  const state = useTool(tool.slug)
  const r = state.status === 'standby' ? undefined : state.reading
  const note = trouble(state)
  const href = '/t/' + tool.slug
  return (
    <li className={'tool-row is-' + state.status}>
      <Link to={href} className="tool-thumb" tabIndex={-1} aria-hidden="true">
        <Readout kind={tool.readout} reading={r} variant="thumb" width={96} height={36} />
      </Link>
      <div className="tool-row-name">
        <span className="tool-row-title">
          <KindGlyph kind={tool.readout} />
          <Link to={href}>{tool.name}</Link>
          <SourceLogos sources={tool.sources} />
        </span>
        <p className="tool-row-ask">{tool.ask}</p>
      </div>
      <p className={'tool-row-answer' + (r ? '' : ' is-quiet')}>{note ?? (r ? r.answer : tool.summary)}</p>
      <div className="tool-row-reading">
        {r && <Num value={r.value} dir={r.dir} className="tool-row-value" />}
        {r && <span className="tool-row-label">{r.label}</span>}
      </div>
      <div className="tool-row-when">
        <span className="tool-row-cadence">{fmtCadence(tool.cadenceMs)}</span>
        <Updated state={state} />
      </div>
      <Link to={href} className="btn btn-secondary tool-row-open" aria-label={`${COPY.open} ${tool.name}`}>
        {COPY.open}
      </Link>
    </li>
  )
}

export default function Shelf() {
  const [filter, setFilter] = useState<Filter>('all')
  const tools = SHELF.filter((t) => inFilter(t, filter))
  return (
    <section id={COPY.id} className="section tool-shelf">
      <div className="container">
        <div className="section-head">
          <h2>{COPY.title}</h2>
          <p>{COPY.sub}</p>
        </div>
        <div className="tool-filters" role="group" aria-label={COPY.columns.tool}>
          {FILTERS.map((f) => (
            <button key={f} type="button" className="chip" aria-pressed={filter === f} onClick={() => setFilter(f)}>
              {COPY.filters[f]}
              <span className="num tool-count">{SHELF.filter((t) => inFilter(t, f)).length}</span>
            </button>
          ))}
        </div>
        <div className="tool-rows-head" aria-hidden="true">
          <span />
          <span>{COPY.columns.tool}</span>
          <span>{COPY.columns.answer}</span>
          <span>{COPY.columns.reading}</span>
          <span className="tool-head-wide">{COPY.columns.updates}</span>
          <span className="tool-head-wide">{COPY.columns.last}</span>
          <span />
        </div>
        <ul className="tool-rows">
          {tools.map((t) => (
            <ShelfRow key={t.slug} tool={t} />
          ))}
        </ul>
        <p className="meta tool-foot">{fill(COPY.foot, { n: SHELF.length })}</p>
      </div>
    </section>
  )
}
