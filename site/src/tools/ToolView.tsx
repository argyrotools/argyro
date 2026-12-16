import { useRef } from 'react'
import type { Reading, ToolViewProps } from '../contracts.ts'
import { fmtPct } from '../ui/format.ts'
import { Icon } from '../ui/icons.tsx'
import { Logo } from '../ui/Logo.tsx'
import { coinLogo, type Row } from './lib.ts'
import { Href, MiniRing, Num, trouble, Updated, useClock, useWidth } from './parts.tsx'
import { Readout, STACK_ALPHA } from './Readout.tsx'
import { getTool } from './registry.ts'
import { useTool } from './runtime.ts'
import './tools.css'

// A running tool. compact: reading, answer, readout and stats in one panel (build trace, token section).
// full: the tool page body: the headline reading, the answer, stats, the big readout, then the rows table.

const COIN_COLS = new Set(['Coin'])
const TOKEN_COLS = new Set(['Token'])
const MONEY_COLS = new Set(['Side', 'Size', 'Price', 'Value']) // green or red by the row's direction
const ADDRESS = /^0x[0-9a-f]{4}…/i

function Stats({ stats }: { stats: NonNullable<Reading['stats']> }) {
  return (
    <dl className="tool-stats">
      {stats.map((s) => (
        <div key={s.label}>
          <dt>{s.label}</dt>
          <dd>
            <Num value={s.value} dir={s.dir} />
          </dd>
        </div>
      ))}
    </dl>
  )
}

function Cell({ col, cell, row }: { col?: string; cell: string; row: Row }) {
  if (col && COIN_COLS.has(col)) {
    return (
      <span className="tool-cell-logo">
        <Logo srcs={[coinLogo(cell)]} symbol={cell} size={20} />
        {cell}
      </span>
    )
  }
  if (col && TOKEN_COLS.has(col)) {
    return (
      <span className="tool-cell-logo">
        <Logo srcs={[row.logo]} symbol={cell} size={20} />
        {cell}
      </span>
    )
  }
  if (col === 'Progress' && /%$/.test(cell)) {
    return (
      <span className="tool-cell-logo">
        <MiniRing pct={parseFloat(cell)} />
        {cell}
      </span>
    )
  }
  if (col === 'Result' && (cell === 'Pass' || cell === 'Fail')) {
    return (
      <span className={'tool-cell-logo tool-result' + (cell === 'Fail' ? ' is-fail' : '')}>
        <Icon name={cell === 'Pass' ? 'check' : 'close'} size={16} />
        {cell}
      </span>
    )
  }
  return <>{cell}</>
}

function Table({ r }: { r: Reading }) {
  const cols = r.columns ?? []
  const rows = (r.rows ?? []) as Row[]
  if (!rows.length) return null
  const links = rows.some((x) => x.href)
  return (
    <div className="panel tool-table-wrap">
      <table className="tool-table">
        <thead>
          <tr>
            {cols.map((c) => (
              <th key={c} scope="col">{c}</th>
            ))}
            {links && <th className="tool-table-link" aria-hidden="true" />}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className={row.dim ? 'is-dim' : undefined}>
              {row.cells.map((cell, j) => {
                const col = cols[j]
                const money = col && MONEY_COLS.has(col) && (row.dir === 'up' || row.dir === 'down') ? ' ' + row.dir : ''
                return (
                  <td key={j} data-col={col} className={'num' + money + (ADDRESS.test(cell) ? ' mono' : '') + (j === 0 ? ' is-first' : '')}>
                    <Cell col={col} cell={cell} row={row} />
                  </td>
                )
              })}
              {links && (
                <td className="tool-table-link">
                  {row.href && (
                    <Href to={row.href} className="tool-proof" label={row.cells.filter(Boolean).join(', ')}>
                      <Icon name="arrow-up-right" size={16} />
                    </Href>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// A stack readout's segments with their shares, the same steps as the bar.
function Legend({ stack }: { stack: NonNullable<Reading['stack']> }) {
  return (
    <ul className="tool-legend">
      {stack.map((s, i) => s.pct > 0 && (
        <li key={s.label}>
          <span className="tool-swatch" style={{ opacity: STACK_ALPHA[i] ?? 0.12 }} />
          <span>{s.label}</span>
          <span className="num">{fmtPct(s.pct)}</span>
        </li>
      ))}
    </ul>
  )
}

export function ToolView({ slug, input, variant, inkHeight = 120 }: ToolViewProps) {
  const def = getTool(slug)
  const state = useTool(slug, { input })
  const ink = useRef<HTMLDivElement>(null)
  const full = variant === 'full'
  const w = useWidth(ink, full ? 800 : 320)
  const now = useClock(state.status === 'stale')
  if (!def) return null
  const r = state.status === 'standby' ? undefined : state.reading
  const note = trouble(state, now)
  const height = !full ? inkHeight : def.readout === 'stack' ? 72 : w < 600 ? 240 : 360

  const head = (
    <div className="tool-view-head">
      {r?.subject && <Logo srcs={[r.subject.logo]} symbol={r.subject.symbol} size={full ? 32 : 24} />}
      <div className="tool-view-nums">
        {r && <Num value={r.value} dir={r.dir} className="tool-view-value" />}
        {r && <span className="tool-view-label">{r.label}</span>}
      </div>
      {!full && <Updated state={state} />}
    </div>
  )
  const readout = (
    <div ref={ink} className="tool-view-ink">
      <Readout kind={def.readout} reading={r} variant={full ? 'full' : 'card'} width={w} height={height} />
      {!full && r?.stack && <Legend stack={r.stack} />}
    </div>
  )

  if (!full) {
    return (
      <div className={'panel tool-view is-compact is-' + state.status}>
        {head}
        <p className="tool-view-answer">{r ? r.answer : def.summary}</p>
        {note && <p className="tool-view-note" role="status">{note}</p>}
        {readout}
        {r?.stats && <Stats stats={r.stats} />}
      </div>
    )
  }

  return (
    <div className={'tool-view is-full is-' + state.status}>
      {head}
      <p className="tool-view-answer">{r ? r.answer : def.summary}</p>
      {note && <p className="tool-view-note" role="status">{note}</p>}
      {r?.stats && <Stats stats={r.stats} />}
      <div className="panel tool-view-chart">
        {readout}
        {r?.stack && <Legend stack={r.stack} />}
      </div>
      {r && <Table r={r} />}
      {def.Detail && <def.Detail state={state} />}
    </div>
  )
}
