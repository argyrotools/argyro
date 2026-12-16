import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Link } from 'react-router-dom'
import { HERO, HOME_TITLE, TOOL_PAGE } from '../content/copy.ts'
import type { Dir, ReadoutKind, SourceId, ToolEvent, ToolState } from '../contracts.ts'
import { fill, fmtUtc } from '../ui/format.ts'
import { Icon } from '../ui/icons.tsx'
import { Logo } from '../ui/Logo.tsx'
import { dayName } from './lib.ts'
import { Readout } from './Readout.tsx'
import { getTool } from './registry.ts'
import { NOT_FOUND, useTool } from './runtime.ts'
import './tools.css'

// Small pieces shared by the shelf, the feed and the tool pages.

// A 16 px plate square with the tool's readout kind drawn in magenta: the tool chip in feed rows.
const GLYPH: Record<ReadoutKind, string> = {
  line: 'M3.5 10.5 6.5 8l2 1.5 4-4.5',
  step: 'M3.5 11H6V8h3v1.5h1.5V5.5h2',
  ring: 'M8 3.75A4.25 4.25 0 1 1 3.75 8',
  bars: 'M4 5.5h6M4 8h8M4 10.5h4',
  stack: 'M3.5 8h4M9 8h2M12.5 8h0',
  band: 'M3.5 8h5.5M10.5 8h2',
  table: 'M4.5 8V5.5M7 8v2.5M9.5 8V4.5M12 8v2',
}
export function KindGlyph({ kind }: { kind: ReadoutKind }) {
  const thick = kind === 'stack' || kind === 'band'
  return (
    <svg className="tool-glyph" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <rect x="0.5" y="0.5" width="15" height="15" rx="3.5" />
      <path d={GLYPH[kind]} strokeWidth={thick ? 2.5 : 1.25} />
    </svg>
  )
}

const SOURCE_LOGO: Record<SourceId, string> = {
  robinhood: '/logos/sources/robinhood-chain.svg',
  launches: '/logos/sources/robinhood-chain.svg', // the launch data wears the chain's mark
  pools: '/logos/coins/ETH.webp', // ETH's own pools on the chain
}
export function SourceLogos({ sources, named = false }: { sources: readonly SourceId[]; named?: boolean }) {
  const names = sources.map((s) => TOOL_PAGE.sources[s]).join(', ')
  return (
    <span className="tool-sources" title={names} {...(named ? {} : { role: 'img', 'aria-label': names })}>
      {sources.map((s) => (
        <span key={s} className="tool-source">
          <Logo srcs={[SOURCE_LOGO[s]]} symbol={TOOL_PAGE.sources[s]} size={16} />
          {named && <span>{TOOL_PAGE.sources[s]}</span>}
        </span>
      ))}
    </span>
  )
}

// Internal paths through the router, everything else in a new tab.
export function Href({ to, className, label, children }: { to: string; className?: string; label?: string; children: ReactNode }) {
  return to.startsWith('/') ? (
    <Link to={to} className={className} aria-label={label}>{children}</Link>
  ) : (
    <a href={to} className={className} aria-label={label} target="_blank" rel="noopener noreferrer">{children}</a>
  )
}

const dirClass = (dir?: Dir) => (dir === 'up' || dir === 'down' ? ' ' + dir : '')

// '+$13.7k' -> 13700, '−2.5 bps' -> -2.5. NaN when there is no number.
function numberIn(s: string) {
  const m = s.replace(/,/g, '').match(/([+\-−]?)\$?(\d+(?:\.\d+)?)\s*([kMB])?/)
  if (!m) return NaN
  const n = Number(m[2]) * (m[3] === 'k' ? 1e3 : m[3] === 'M' ? 1e6 : m[3] === 'B' ? 1e9 : 1)
  return m[1] === '-' || m[1] === '−' ? -n : n
}

// A live number: changes are instant, with a short flash behind it (green or red when it is money, neutral otherwise).
export function Num({ value, dir, className = '' }: { value: string; dir?: Dir; className?: string }) {
  const flash = useRef<HTMLSpanElement>(null)
  const prev = useRef(value)
  useEffect(() => {
    const before = prev.current
    prev.current = value
    const el = flash.current
    if (before === value || !el || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const a = numberIn(before)
    const b = numberIn(value)
    el.dataset.dir = !dir || dir === 'flat' || Number.isNaN(a) || Number.isNaN(b) || a === b ? '' : b > a ? 'up' : 'down'
    el.animate([{ opacity: 0 }, { opacity: 1, offset: 0.31 }, { opacity: 0 }], { duration: 580, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' })
  }, [value, dir])
  return (
    <span className={'num tool-num' + dirClass(dir) + (className ? ' ' + className : '')}>
      <span ref={flash} className="tool-flash" aria-hidden="true" />
      {value}
    </span>
  )
}

// The line under a tool's reading when it is not simply live: stale, or its source failing.
export function trouble(state: ToolState, now = Date.now()): string | undefined {
  const r = state.reading
  if (state.status === 'error') return state.error === NOT_FOUND ? TOOL_PAGE.token.missing : fill(TOOL_PAGE.error, { source: state.error ?? '' })
  if (state.status === 'stale' && r) return fill(TOOL_PAGE.stale, { s: Math.max(1, Math.round((now - r.at) / 1000)), time: fmtUtc(r.at) })
  return undefined
}

// When the reading is from: '08:14:07 UTC', or a stale pill. Nothing before the first reading.
export function Updated({ state }: { state: ToolState }) {
  const r = state.reading
  if (!r) return null
  if (state.status === 'stale') return <span className="pill pill-stale num">{fill(HERO.plateStale, { time: fmtUtc(r.at, false) })}</span>
  return <span className="tool-time num">{fill(HERO.plateUpdated, { time: fmtUtc(r.at) })}</span>
}

// The tab title while a page is open; the home's comes back after. Not the title that was there before: a visit that
// starts on /tools loads that page's own head, and handing that back would leave the home titled "tools".
export function useTitle(title: string) {
  useEffect(() => {
    document.title = title
    return () => {
      document.title = HOME_TITLE
    }
  }, [title])
}

// Re-render every second while on (stale lines count up).
export function useClock(on: boolean) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!on) return
    const t = setInterval(() => {
      setNow(Date.now())
    }, 1_000)
    return () => {
      clearInterval(t)
    }
  }, [on])
  return now
}

// The CSS width of an element, kept current.
export function useWidth(ref: RefObject<HTMLElement | null>, fallback = 0) {
  const [w, setW] = useState(fallback)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    setW(Math.floor(el.clientWidth))
    const ro = new ResizeObserver(() => {
      setW(Math.floor(el.clientWidth))
    })
    ro.observe(el)
    return () => {
      ro.disconnect()
    }
  }, [ref])
  return w
}

// A 16 px progress ring for a '73.5%' cell.
export function MiniRing({ pct }: { pct: number }) {
  const f = Math.min(1, Math.max(0, pct / 100))
  const c = 2 * Math.PI * 6
  return (
    <svg className="tool-miniring" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="8" r="6" />
      <circle cx="8" cy="8" r="6" strokeDasharray={`${f * c} ${c}`} transform="rotate(-90 8 8)" />
    </svg>
  )
}

// Feed times in UTC, one format: '09:58' today, 'Wed 21:00' before.
const DAY_MS = 86_400_000
export const eventTime = (at: number, now = Date.now()) =>
  (Math.floor(at / DAY_MS) === Math.floor(now / DAY_MS) ? '' : dayName(at).slice(0, 3) + ' ') + fmtUtc(at, false)

// One feed row: UTC time, the tool chip, the sentence, the value and a proof link.
export function EventRow({ e }: { e: ToolEvent }) {
  const def = getTool(e.slug)
  return (
    <li className="tool-event">
      <span className="tool-event-time num">{eventTime(e.at)}</span>
      {def && (
        <Link to={'/t/' + def.slug} className="tool-chip">
          <KindGlyph kind={def.readout} />
          <span>{def.name}</span>
        </Link>
      )}
      <span className="tool-event-text">
        {e.subject && <Logo srcs={[e.subject.logo]} symbol={e.subject.symbol} size={20} />}
        <span>{e.text}</span>
      </span>
      <span className={'tool-event-value num' + dirClass(e.dir)}>{e.value}</span>
      {e.href ? (
        <Href to={e.href} className="tool-proof" label={e.text}>
          <Icon name="arrow-up-right" size={16} />
        </Href>
      ) : (
        <span className="tool-proof" aria-hidden="true" />
      )}
    </li>
  )
}

// A live card for one tool: name, reading, readout and answer. The whole card opens the tool.
export function ToolCard({ slug }: { slug: string }) {
  const def = getTool(slug)
  const state = useTool(slug)
  const box = useRef<HTMLDivElement>(null)
  const w = useWidth(box, 240)
  if (!def) return null
  const r = state.status === 'standby' ? undefined : state.reading
  return (
    <Link to={'/t/' + slug} className={'panel tool-card is-' + state.status}>
      <span className="tool-card-head">
        <KindGlyph kind={def.readout} />
        <span className="tool-card-name">{def.name}</span>
        <Updated state={state} />
      </span>
      <span className="tool-card-nums">
        {r && <Num value={r.value} dir={r.dir} className="tool-card-value" />}
        {r && <span className="tool-card-label">{r.label}</span>}
      </span>
      <span ref={box} className="tool-card-ink">
        <Readout kind={def.readout} reading={r} variant="card" width={w} height={64} />
      </span>
      <span className="tool-card-answer">{r ? r.answer : def.summary}</span>
    </Link>
  )
}
