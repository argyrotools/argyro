import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { TOOL_PAGE, TRACE as COPY } from '../content/copy.ts'
import type { BuildStage, RunLogLine, ToolDef, ToolState } from '../contracts.ts'
import { BREAKPOINTS, mq } from '../config.ts'
import { getTool } from '../tools/registry.ts'
import { toolSource, useRunLog, useTool } from '../tools/runtime.ts'
import { searchShelf } from '../tools/shelf.ts'
import { ToolView } from '../tools/ToolView.tsx'
import { fill, fmtCadence, fmtNum, fmtUtc } from '../ui/format.ts'
import { Code, blockEnd, findLine, paint } from './bits.tsx'
import './sections.css'

const STAGES: BuildStage[] = ['reading', 'data', 'writing', 'testing', 'live']
const WINDOW = 24 // lines of code shown under 1280 before "Show all"
const RUNLOG = 10 // newest run log lines shown under the tool

function useWide() {
  const query = mq(BREAKPOINTS.laptop)
  const [wide, setWide] = useState(() => matchMedia(query).matches)
  useEffect(() => {
    const m = matchMedia(query)
    const on = () => setWide(m.matches)
    m.addEventListener('change', on)
    return () => {
      m.removeEventListener('change', on)
    }
  }, [query])
  return wide
}

// The served source of a tool and the first 7 hex of its SHA-256 (crypto.subtle needs a secure context: https or
// localhost; elsewhere the sha is left out rather than faked).
function useSource(slug: string) {
  const [src, setSrc] = useState<{ slug: string; text: string; sha?: string }>()
  useEffect(() => {
    let live = true
    toolSource(slug).then(async (text) => {
      let sha: string | undefined
      if (text && globalThis.crypto?.subtle) {
        const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
        sha = [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 7)
      }
      if (live) setSrc({ slug, text, sha })
    })
    return () => {
      live = false
    }
  }, [slug])
  return src?.slug === slug ? src : undefined
}

// Which lines of the tool file do each step.
function stageLines(text: string): Record<BuildStage, Set<number>> {
  const lines = text.split('\n')
  const set = (...ranges: [number, number][]) => {
    const s = new Set<number>()
    for (const [a, b] of ranges) if (a >= 0) for (let i = a; i <= b; i++) s.add(i)
    return s
  }
  const each = (re: RegExp): [number, number][] => lines.flatMap((l, i): [number, number][] => (re.test(l) ? [[i, i]] : []))
  const block = (re: RegExp): [number, number] => {
    const i = findLine(lines, re)
    return [i, i < 0 ? -1 : blockEnd(lines, i)]
  }
  const slug = findLine(lines, /^\s*slug\s*:/)
  const run = findLine(lines, /^\s*(async\s+)?run\s*[(:]/)
  return {
    reading: set(...each(/^\s*(name|ask)\s*:/), block(/^\s*keywords\s*:/)),
    data: set(block(/^\s*calls\s*:/), ...each(/\bkit\.(robinhood|launches|pools)\b/)),
    writing: set([slug > 0 ? slug - 1 : slug, run > 0 ? run - 1 : slug]),
    testing: set(...each(/\b(hidden|showable|isShowable|isHiddenSymbol|isFinite)\s*\(/)),
    live: set(run < 0 ? [-1, -1] : [run, blockEnd(lines, run)]),
  }
}

type Step = { at?: number; detail?: string }

// '212 ms', '0.4 s', '09:23 UTC' never break between the number and its unit.
const keepUnits = (text: string) => text.replace(/(\d) (ms|s|UTC)\b/g, '$1\u00a0$2')

// One real tool followed through the five steps, with the numbers from this page's own run of it.
function steps(tool: ToolDef, state: ToolState, log: RunLogLine[], src?: { text: string; sha?: string }): Record<BuildStage, Step> {
  const of = (stage: BuildStage) => log.filter((l) => l.stage === stage)
  const live = of('live')[0]

  const match = searchShelf(tool.ask, 12).find((m) => m.slug === tool.slug)
  const reading: Step = {
    at: of('reading')[0]?.at ?? state.startedAt,
    detail: match && fill(COPY.detail.reading, {
      terms: match.terms.map((t) => '“' + t + '”').join(' · '),
      name: tool.name,
      score: fmtNum(match.score, 2),
    }),
  }

  const data = of('data')
  const firstMs = data.map((l) => l.ms).filter((ms): ms is number => ms !== undefined)
  const dataStep: Step = {
    at: data[0]?.at,
    detail: data.length && firstMs.length
      ? fill(COPY.detail.data, { calls: tool.calls.length, ms: fmtNum(Math.min(...firstMs)) })
      : undefined,
  }

  const text = src?.text ?? ''
  const lines = text ? text.split('\n').length - (text.endsWith('\n') ? 1 : 0) : 0
  const writeTpl = src?.sha ? COPY.detail.writing : COPY.detail.writing.replace(/, sha \{sha\}/, '')
  const writing: Step = {
    at: of('writing')[0]?.at ?? data[0]?.at,
    detail: text ? fill(writeTpl, { file: tool.file, lines: fmtNum(lines), version: tool.version, sha: src?.sha ?? '' }) : undefined,
  }

  // The runtime's own checks, logged at the first reading; a failed one starts with 'failed: ' (a blocked call is
  // one failed line each, already counted by the kit-only check).
  const checks = of('testing').filter((l) => !l.text.startsWith('failed: blocked'))
  const passed = checks.filter((l) => !l.text.startsWith('failed: '))
  const testing: Step = {
    at: checks[0]?.at,
    detail: checks.length && state.reading
      ? fill(COPY.detail.testing, { passed: passed.length, total: checks.length, list: passed.map((l) => l.text).join(', ') })
      : undefined,
  }

  const liveStep: Step = {
    at: live?.at ?? (state.reading ? state.reading.at : undefined),
    detail: state.reading && fill(state.ticks === 1 ? COPY.detail.live.replace('{ticks} updates', '{ticks} update') : COPY.detail.live, {
      cadence: fmtCadence(tool.cadenceMs),
      time: fmtUtc(state.reading.at),
      ticks: fmtNum(state.ticks),
    }),
  }
  const out = { reading, data: dataStep, writing, testing, live: liveStep }
  // Shown in step order, the times never run backwards: a shelf tool's file is loaded before its data answers, so
  // "Writing the tool" shows the time by which the steps above it were done too.
  let last = 0
  for (const s of STAGES) {
    const at = out[s].at
    if (at !== undefined) last = out[s].at = Math.max(at, last)
  }
  return out
}

export default function BuildTrace() {
  const [slug, setSlug] = useState<string>(COPY.tools[0])
  const [stage, setStage] = useState<BuildStage>('reading')
  const [all, setAll] = useState(false)
  const wide = useWide()
  const tool = getTool(slug)
  const state = useTool(slug)
  const log = useRunLog(slug)
  const src = useSource(slug)
  const painted = useMemo(() => (src?.text ? { lines: paint(src.text), stages: stageLines(src.text) } : undefined), [src])
  const trace = tool ? steps(tool, state, log, src) : undefined
  const hl = painted?.stages[stage]
  const pick = (s: string) => {
    setSlug(s)
    setAll(false)
  }

  // Every new reading pings the bead at Live: a thin ring that widens and fades (transform and opacity only).
  const bead = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!state.ticks || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    bead.current?.animate(
      [{ transform: 'scale(1)', opacity: 0.9 }, { transform: 'scale(2.8)', opacity: 0 }],
      { duration: 700, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', pseudoElement: '::after' },
    )
  }, [state.ticks])

  // Selecting a step brings its first line to the top of the code panel (wide layout: the panel scrolls).
  const view = useRef<HTMLDivElement>(null)
  const rows = useRef(new Map<number, HTMLDivElement>())
  useEffect(() => {
    if (!wide || !view.current || !hl) return
    const first = Math.min(...hl)
    const row = rows.current.get(first - 1) ?? rows.current.get(first) // one whole line of context above
    if (row) view.current.scrollTop = row.offsetTop
  }, [wide, hl, slug])

  const first = hl && hl.size ? Math.min(...hl) : 0
  const from = wide || all ? 0 : Math.max(0, Math.min(first - 2, (painted?.lines.length ?? 0) - WINDOW))
  const to = wide || all ? undefined : from + WINDOW
  const rowRef = useCallback((i: number, el: HTMLDivElement | null) => {
    if (el) rows.current.set(i, el)
    else rows.current.delete(i)
  }, [])
  // The listing only changes with the file, the step or the window, not on every tick of the tool.
  const listing = useMemo(
    () => painted && <Code lines={painted.lines} from={from} to={to} highlight={hl} rowRef={rowRef} />,
    [painted, from, to, hl, rowRef],
  )

  return (
    <section id={COPY.id} className="section">
      <div className="container">
        <div className="section-head">
          <h2>{COPY.title}</h2>
          <p>{COPY.sub}</p>
        </div>

        {/* Tabs: one tab stop, the arrow keys move between tools. */}
        <div className="sec-trace-tabs" role="tablist" aria-label={COPY.title} onKeyDown={(e) => {
          const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
          if (!step) return
          const list = COPY.tools
          const next = list[(list.indexOf(slug as (typeof list)[number]) + step + list.length) % list.length]
          pick(next)
          document.getElementById('sec-tab-' + next)?.focus()
        }}>
          {COPY.tools.map((s) => (
            <button key={s} type="button" role="tab" className="chip" id={'sec-tab-' + s} aria-selected={s === slug}
              tabIndex={s === slug ? 0 : -1} aria-controls="sec-trace-panel" onClick={() => pick(s)}>
              {getTool(s)?.name ?? s}
            </button>
          ))}
        </div>

        <div className="sec-trace" id="sec-trace-panel" role="tabpanel" aria-labelledby={'sec-tab-' + slug}>
          <div className="panel sec-trace-log">
            {tool && <p className="sec-trace-ask">“{tool.ask}”</p>}
            <ol className="sec-trace-steps">
              {STAGES.map((s) => {
                const step = trace?.[s]
                const done = !!step?.detail
                return (
                  <li key={s} data-done={done || undefined} data-live={(s === 'live' && done) || undefined}>
                    <button type="button" className="sec-trace-step" aria-pressed={s === stage} onClick={() => setStage(s)}>
                      <span ref={s === 'live' ? bead : undefined} className="sec-trace-dot" aria-hidden="true" />
                      <span className="sec-trace-time num">{step?.at && done ? fmtUtc(step.at) + ' UTC' : ''}</span>
                      <span className="sec-trace-label">{COPY.stages[s]}</span>
                      {step?.detail && <span className="sec-trace-detail">{keepUnits(step.detail)}</span>}
                    </button>
                  </li>
                )
              })}
            </ol>
          </div>

          <div className="sec-trace-tool">
            <ToolView slug={slug} variant="compact" />
            {log.length > 0 && (
              <div className="panel sec-runlog">
                <div className="sec-panel-bar">
                  <span>{TOOL_PAGE.panels.log}</span>
                </div>
                {/* Newest first; on wide screens the panel takes only the height left beside the steps. */}
                <ol className="sec-runlog-lines mono" data-tidy-ignore={wide || undefined}>
                  {log.slice(-RUNLOG).reverse().map((l) => (
                    <li key={l.at + l.stage + l.text}>
                      <span className="sec-runlog-at num">{fmtUtc(l.at)}</span>
                      <span className="sec-runlog-stage">{l.stage}</span>
                      <span className="sec-runlog-text">{l.text}</span>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>

          <div className="panel sec-trace-code">
            <div className="sec-panel-bar">
              <span>{COPY.code}</span>
              {tool && <span className="mono">{tool.file}</span>}
            </div>
            <div ref={view} className="sec-trace-view" data-lenis-prevent="" data-tidy-ignore={wide || undefined}>
              {listing}
            </div>
            {!wide && painted && !all && painted.lines.length > WINDOW && (
              <button type="button" className="btn btn-secondary sec-trace-all" onClick={() => setAll(true)}>
                {fill(TOOL_PAGE.showCode, { n: painted.lines.length })}
              </button>
            )}
          </div>

        </div>

        <p className="sec-note">{COPY.note}</p>
      </div>
    </section>
  )
}
