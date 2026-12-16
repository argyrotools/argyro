import { lazy, useEffect, useState, type FormEvent } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { SITE } from '../config.ts'
import { SOON, TOOL_PAGE } from '../content/copy.ts'
import type { ToolDef } from '../contracts.ts'
import { EX_NO_TOOL } from '../explore/copy.ts'
import { fill, fmtCadence, fmtUtc, isAddress } from '../ui/format.ts'
import { Icon } from '../ui/icons.tsx'
import { SourceLogos, ToolCard, Updated, useTitle } from '../tools/parts.tsx'
import { loadBuilt, useBuiltVersion } from '../tools/built.ts'
import { SHELF, getTool } from '../tools/registry.ts'
import { toolSource, useRunLog, useTool } from '../tools/runtime.ts'
import { ToolView } from '../tools/ToolView.tsx'
import '../tools/tools.css'

// /t/:slug: one tool, full view. Token tools take ?token=0x…; without one they show the launch closest to graduating.

const MissingPage = lazy(() => import('./MissingPage.tsx'))

const CODE_LINES = 40
const LOG_LINES = 40

function TokenField({ value, invalid, symbol, onCheck }: { value: string; invalid: boolean; symbol?: string; onCheck: (a: string) => void }) {
  const [text, setText] = useState(value)
  const [bad, setBad] = useState(false)
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!isAddress(text)) {
      setBad(true)
      return
    }
    setBad(false)
    onCheck(text.trim())
  }
  const note = bad || invalid ? TOOL_PAGE.token.invalid : !value && symbol ? fill(TOOL_PAGE.token.default, { symbol }) : ''
  return (
    <form className="tool-token" onSubmit={submit} noValidate>
      <label htmlFor="tool-token-input" className="tool-token-label">{TOOL_PAGE.token.label}</label>
      <div className="tool-token-row">
        <input id="tool-token-input" className="mono tool-token-input" value={text} placeholder={TOOL_PAGE.token.placeholder}
          spellCheck={false} autoComplete="off" autoCapitalize="off" aria-invalid={bad || invalid || undefined}
          aria-describedby="tool-token-note" onChange={(e) => setText(e.target.value)} />
        <button type="submit" className="btn btn-secondary btn-lg">{TOOL_PAGE.token.check}</button>
      </div>
      <p id="tool-token-note" className={'tool-token-note' + (bad || invalid ? ' is-bad' : '')} aria-live="polite">{note}</p>
    </form>
  )
}

function HowItRuns({ def, input }: { def: ToolDef; input?: string }) {
  const log = useRunLog(def.slug, input)
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => {
      setCopied(false)
    }, 2_000)
    return () => {
      clearTimeout(t)
    }
  }, [copied])
  const copy = () => {
    void navigator.clipboard?.writeText(location.href).then(() => setCopied(true), () => {})
  }
  return (
    <div className="panel tool-runs">
      <h2 className="tool-panel-title">{TOOL_PAGE.panels.runs}</h2>
      <h3 className="tool-sub">{TOOL_PAGE.panels.calls}</h3>
      <ul className="tool-calls">
        {def.calls.map((c) => (
          <li key={c.call}>
            <code className="mono">{c.call}</code>
            <span className="tool-call-meta">{c.everyMs ? <span>{fmtCadence(c.everyMs)}</span> : null}</span>
          </li>
        ))}
      </ul>
      <h3 className="tool-sub">{TOOL_PAGE.panels.log}</h3>
      <ol className="tool-log mono">
        {log.slice(-LOG_LINES).reverse().map((l, i) => (
          <li key={l.at + ':' + i + ':' + l.text} className={l.text.startsWith('failed: ') ? 'is-failed' : undefined}>
            <span className="num tool-log-at">{fmtUtc(l.at)}</span>
            <span className="tool-log-stage">{l.stage}</span>
            <span className="tool-log-text">{l.text}</span>
          </li>
        ))}
      </ol>
      <div className="tool-actions">
        <button type="button" className="btn btn-secondary" onClick={copy}>
          <Icon name={copied ? 'check' : 'copy'} size={16} />
          <span aria-live="polite">{copied ? TOOL_PAGE.copied : TOOL_PAGE.copyLink}</span>
        </button>
        <button type="button" className="btn btn-ghost" disabled>
          {TOOL_PAGE.remix}
          <span className="pill pill-soon">{TOOL_PAGE.soon}</span>
        </button>
        <button type="button" className="btn btn-ghost" disabled>
          {TOOL_PAGE.alert}
          <span className="pill pill-soon">{TOOL_PAGE.soon}</span>
        </button>
      </div>
    </div>
  )
}

function Code({ def }: { def: ToolDef }) {
  const [text, setText] = useState('')
  const [all, setAll] = useState(false)
  useEffect(() => {
    let live = true
    setAll(false)
    void toolSource(def.slug).then((t) => {
      if (live) setText(t)
    })
    return () => {
      live = false
    }
  }, [def.slug])
  if (!text) return null
  const lines = text.replace(/\n$/, '').split('\n')
  const shown = all ? lines : lines.slice(0, CODE_LINES)
  return (
    <section className="tool-code-wrap" aria-label={TOOL_PAGE.panels.code}>
      <div className="tool-code-head">
        <h2 className="tool-panel-title">{TOOL_PAGE.panels.code}</h2>
        <span className="mono meta">{def.file}</span>
      </div>
      <div className="panel tool-code">
        <ol className="mono">
          {shown.map((l, i) => (
            <li key={i} className={/^\s*\/\//.test(l) ? 'is-comment' : undefined}>
              <span className="tool-code-n num" aria-hidden="true">{i + 1}</span>
              <span className="tool-code-l">{l || ' '}</span>
            </li>
          ))}
        </ol>
        {lines.length > CODE_LINES && !all && (
          <button type="button" className="btn btn-secondary tool-code-more" onClick={() => setAll(true)}>
            <Icon name="code" size={16} />
            {fill(TOOL_PAGE.showCode, { n: lines.length })}
          </button>
        )}
      </div>
    </section>
  )
}

// Four other tools: the ones reading the same source first.
function more(def: ToolDef) {
  const others = SHELF.filter((t) => t.slug !== def.slug)
  const near = others.filter((t) => t.sources.some((s) => def.sources.includes(s)))
  return [...near, ...others.filter((t) => !near.includes(t))].slice(0, 4)
}

export default function ToolPage() {
  const { slug = '' } = useParams()
  useBuiltVersion()
  const def = getTool(slug)
  // Not on the shelf: maybe a built tool; the page waits for it, then says it is missing.
  const [missing, setMissing] = useState('')
  useEffect(() => {
    if (!def) void loadBuilt(slug).then((d) => !d && setMissing(slug))
  }, [slug, def])
  const [params, setParams] = useSearchParams()
  const token = (params.get('token') ?? '').trim()
  const input = def?.needs === 'token' && isAddress(token) ? token.toLowerCase() : undefined
  const state = useTool(slug, { input, enabled: !!def })
  useTitle(def ? `${SITE.name}: ${def.name}` : EX_NO_TOOL.title)

  if (!def) return missing === slug ? <MissingPage copy={EX_NO_TOOL} /> : null

  const parent = def.parent ? getTool(def.parent) : undefined
  return (
    <main className="tool-page">
      <div className="container">
        <nav className="tool-crumb" aria-label={TOOL_PAGE.back}>
          <Link to="/tools">{TOOL_PAGE.back}</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">{def.name}</span>
        </nav>
        <header className="tool-page-head">
          <h1>{def.name}</h1>
          <p className="tool-lead">{def.ask}</p>
          <div className="tool-meta-row">
          <dl className="tool-meta">
            <div>
              <dt>{TOOL_PAGE.meta.reads}</dt>
              <dd><SourceLogos sources={def.sources} named /></dd>
            </div>
            <div>
              <dt>{TOOL_PAGE.meta.updates}</dt>
              <dd>{fmtCadence(def.cadenceMs)}</dd>
            </div>
            <div>
              <dt>{TOOL_PAGE.meta.version}</dt>
              <dd className="num">{def.version}</dd>
            </div>
            <div>
              <dt>{TOOL_PAGE.meta.by}</dt>
              <dd>{def.author === 'house' ? TOOL_PAGE.house : TOOL_PAGE.built}</dd>
            </div>
            {parent && (
              <div>
                <dt>{TOOL_PAGE.meta.parent}</dt>
                <dd><Link to={'/t/' + parent.slug}>{parent.name}</Link></dd>
              </div>
            )}
          </dl>
          <p className="tool-meta-status">
            {state.status === 'live' && <span className="pill pill-live">{SOON.live}</span>}
            <Updated state={state} />
          </p>
          </div>
        </header>

        {def.needs === 'token' && (
          <TokenField key={token} value={input ?? ''} invalid={!!token && !input} symbol={state.reading?.subject?.symbol}
            onCheck={(a) => setParams({ token: a })} />
        )}

        <div className="tool-page-grid">
          <ToolView slug={def.slug} input={input} variant="full" />
          <aside className="tool-page-side">
            <HowItRuns def={def} input={input} />
          </aside>
        </div>

        <Code def={def} />

        <section className="tool-more" aria-labelledby="tool-more-title">
          <h2 id="tool-more-title" className="tool-panel-title">{TOOL_PAGE.panels.more}</h2>
          <div className="tool-cards">
            {more(def).map((t) => (
              <ToolCard key={t.slug} slug={t.slug} />
            ))}
          </div>
        </section>
      </div>
    </main>
  )
}
