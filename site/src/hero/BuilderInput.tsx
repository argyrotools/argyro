import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { FEATURED_SLUG, SITE } from '../config.ts'
import { HERO } from '../content/copy.ts'
import { MATCH_NEAR, MATCH_OPEN, type BuildPhase, type BuilderInputProps, type BuildStage, type RunLogLine, type ShelfMatch } from '../contracts.ts'
import { BUILD_API, loadBuilt } from '../tools/built.ts'
import { getTool } from '../tools/registry.ts'
import { useTool } from '../tools/runtime.ts'
import { searchShelf } from '../tools/shelf.ts'
import { fill, fmtCadence, isAddress } from '../ui/format.ts'
import { Icon } from '../ui/icons.tsx'
import { savedHold } from './HoldBar.tsx'
import { EASE_OUT, reducedMotion } from './opening.ts'
import { botToken } from './turnstile.ts'

// The builder: one line, the send key, starter chips and the result line for every build phase.
// A sentence is matched against the shelf on the client first: a match opens that tool live (the hero lights its
// plate; the footer goes to its page), a token tool asks for a token. Anything else goes to the build server when
// SITE.buildsOpen: its real stages stream in, and the finished tool opens like a shelf tool. With builds closed, or
// the server out of reach, it gets the honest "not open yet" line with the closest tools. It never pretends to build.

const STAGES: BuildStage[] = ['reading', 'data', 'writing', 'testing', 'live']
const toolHref = (m: ShelfMatch) => '/t/' + m.slug + (m.input ? '?token=' + m.input : '')

// The hero starts on its own end state: the featured tool matched and live (the opening plays the way there).
// The home passes `start`: its own sentence and the tool it matches.
type Start = { slug: string; sentence: string }
function initialPhase(hero: boolean, start?: Start): BuildPhase {
  if (import.meta.env.DEV && hero) {
    const sample = devSample()
    if (sample) return sample
  }
  const s = start ?? { slug: FEATURED_SLUG, sentence: getTool(FEATURED_SLUG)?.ask ?? '' }
  return hero && s.sentence ? { phase: 'matched', sentence: s.sentence, match: { slug: s.slug, score: 1, terms: [] } } : { phase: 'idle' }
}

export function BuilderInput({ variant, onPhase, start, chips }: BuilderInputProps & { start?: Start }) {
  const hero = variant === 'hero'
  const id = useId()
  const navigate = useNavigate()
  const inputRef = useRef<HTMLInputElement>(null)
  const resultRef = useRef<HTMLDivElement>(null)
  const [phase, setPhase] = useState<BuildPhase>(() => initialPhase(hero, start))
  const prevPhase = useRef(phase)
  const needs = phase.phase === 'needs-input'
  // The suggestion for token tools: the launch closest to graduating (the graduation watch leader).
  const grad = useTool('graduation-watch', { enabled: needs })
  const subject = grad.reading?.subject
  const suggestion = subject?.address ? { address: subject.address, symbol: subject.symbol } : undefined

  const report = useRef(onPhase)
  report.current = onPhase
  // Dev screenshots of a phase (?state=): the hero's field shows it too.
  useEffect(() => {
    if (import.meta.env.DEV && hero && devSample()) report.current?.(prevPhase.current)
  }, [hero])

  const go = (next: BuildPhase) => {
    report.current?.(next)
    if (!hero && (next.phase === 'matched' || next.phase === 'live')) {
      navigate(next.phase === 'matched' ? toolHref(next.match) : '/t/' + next.slug)
      return
    }
    setPhase(next)
    if (next.phase === 'needs-input' && inputRef.current) {
      inputRef.current.value = ''
      inputRef.current.focus()
    }
  }

  // One build at a time from this field; a new sentence or leaving the page stops listening to the last one.
  const building = useRef<AbortController | null>(null)
  useEffect(() => () => building.current?.abort(), [])

  const build = async (sentence: string, near: ShelfMatch[]) => {
    const ctl = (building.current = new AbortController())
    let cur: Extract<BuildPhase, { phase: 'building' }> = { phase: 'building', sentence, stage: 'reading', log: [], startedAt: Date.now() }
    let end: BuildPhase | undefined
    go(cur)
    let token: string
    try {
      token = await botToken(ctl.signal)
    } catch {
      if (!ctl.signal.aborted) go({ phase: 'failed', sentence, reason: HERO.result.botFailed })
      return
    }
    try {
      const input = sentence.match(/0x[0-9a-fA-F]{40}/)?.[0]
      const res = await fetch(BUILD_API + '/api/build', {
        // A holder's pass (HoldBar) moves the build onto the wallet's own 50 a day and the bigger model.
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sentence, input, token, pass: savedHold()?.pass }), signal: ctl.signal,
      })
      if (!res.ok || !res.body) throw new Error('build server ' + res.status)
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
      let buf = ''
      while (!end) {
        const { value, done } = await reader.read()
        if (done) break
        buf += value
        let cut
        while (!end && (cut = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, cut)
          buf = buf.slice(cut + 2)
          const event = /^event: (.+)$/m.exec(block)?.[1]
          const data = JSON.parse(/^data: (.+)$/m.exec(block)?.[1] ?? 'null') as Record<string, unknown> | null
          if (!data) continue
          if (event === 'stage' && STAGES.includes(data.stage as BuildStage)) {
            const line: RunLogLine = { at: Number(data.at) || Date.now(), stage: data.stage as BuildStage, text: String(data.text ?? '').slice(0, 160) }
            if (typeof data.ms === 'number') line.ms = data.ms
            // The stage only moves forward; a later line about an earlier stage (a data call timed) shows under it.
            const stage = STAGES.indexOf(line.stage) > STAGES.indexOf(cur.stage) ? line.stage : cur.stage
            cur = { ...cur, stage, log: [...cur.log, line] }
            go(cur)
          } else if (event === 'done') {
            const slug = typeof data.slug === 'string' ? data.slug : ''
            if (data.phase === 'live' && slug && (await loadBuilt(slug))) end = { phase: 'live', sentence, slug, ms: Number(data.ms) || 0 }
            else if (data.phase === 'limit') end = { phase: 'limit', sentence, resetsAt: Number(data.resetsAt) || 0 }
            else end = { phase: 'failed', sentence, reason: typeof data.reason === 'string' ? data.reason.slice(0, 200) : '' }
          }
        }
      }
    } catch {
      if (ctl.signal.aborted) return
      // Never reached the server: builds are not open here.
      if (!cur.log.length) end = { phase: 'no-match', sentence, near }
    }
    if (!ctl.signal.aborted) go(end ?? { phase: 'failed', sentence, reason: '' })
  }

  const ask = (raw: string) => {
    const sentence = raw.trim()
    if (!sentence) {
      inputRef.current?.focus()
      return
    }
    building.current?.abort()
    // A bare address after "needs a token" runs the waiting tool on it.
    if (phase.phase === 'needs-input' && isAddress(sentence)) {
      go({ phase: 'matched', sentence: phase.sentence, match: { ...phase.match, input: sentence } })
      return
    }
    const found = searchShelf(sentence)
    const top = found[0]
    if (top && top.score >= MATCH_OPEN) {
      if (getTool(top.slug)?.needs === 'token' && !top.input) go({ phase: 'needs-input', sentence, match: top, suggestion })
      else go({ phase: 'matched', sentence, match: top })
      return
    }
    const near = found.filter((m) => m.score >= MATCH_NEAR).slice(0, 3)
    if (SITE.buildsOpen) void build(sentence, near)
    else go({ phase: 'no-match', sentence, near })
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    ask(inputRef.current?.value ?? '')
  }

  const fillAndAsk = (sentence: string) => {
    if (inputRef.current) inputRef.current.value = sentence
    ask(sentence)
  }

  // The result line arrives with the plate: in the hero a new match waits for the switch-on, a repeat shows at once.
  useLayoutEffect(() => {
    const before = prevPhase.current
    prevPhase.current = phase
    const el = resultRef.current
    if (before === phase || !el || reducedMotion() || (before.phase === 'building' && phase.phase === 'building')) return
    const again = before.phase === 'matched' && phase.phase === 'matched' && before.match.slug === phase.match.slug
    const delay = hero && (phase.phase === 'matched' || phase.phase === 'live') && !again ? 1100 : 0
    el.animate([{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }],
      { delay, duration: 240, easing: EASE_OUT, fill: 'backwards' })
  }, [phase, hero])

  let result: ReactNode = null
  switch (phase.phase) {
    case 'matched':
    case 'live': {
      const slug = phase.phase === 'matched' ? phase.match.slug : phase.slug
      const tool = getTool(slug)
      const href = phase.phase === 'matched' ? toolHref(phase.match) : '/t/' + slug
      if (tool) {
        result = (
          <p className="hero-result-line">
            {phase.phase === 'live'
              ? fill(HERO.result.built, { secs: Math.max(1, Math.round(phase.ms / 1000)), name: tool.name, cadence: fmtCadence(tool.cadenceMs) })
              : fill(HERO.result.matched, { name: tool.name, cadence: fmtCadence(tool.cadenceMs) })}{' '}
            <Link className="hero-result-link" to={href}>
              {HERO.result.open}
              <Icon name="arrow-right" size={16} />
            </Link>
          </p>
        )
      }
      break
    }
    case 'needs-input': {
      const tool = getTool(phase.match.slug)
      const s = suggestion ?? phase.suggestion
      const text = fill(HERO.result.needsInput, { name: tool?.name ?? '', symbol: s?.symbol ?? '' })
      result = (
        <div className="hero-result-row">
          <p className="hero-result-line">{s ? text : text.slice(0, text.indexOf('.') + 1)}</p>
          {s && (
            <button type="button" className="btn btn-secondary"
              onClick={() => go({ phase: 'matched', sentence: phase.sentence, match: { ...phase.match, input: s.address } })}>
              {fill(HERO.result.useSuggestion, { symbol: s.symbol })}
            </button>
          )}
        </div>
      )
      break
    }
    case 'no-match':
      result = (
        <div className="hero-result-row">
          <p className="hero-result-line">{HERO.result.noMatch}</p>
          {phase.near.length > 0 && (
            <div className="hero-near">
              <span className="hero-near-label">{HERO.result.near}</span>
              {phase.near.map((m) => {
                const t = getTool(m.slug)
                return t ? (
                  <button key={m.slug} type="button" className="chip" onClick={() => fillAndAsk(t.ask)}>
                    {t.name}
                  </button>
                ) : null
              })}
            </div>
          )}
        </div>
      )
      break
    case 'building': {
      const at = STAGES.indexOf(phase.stage)
      result = (
        <ol className="hero-stages">
          {STAGES.map((st, i) => {
            const line = phase.log.findLast((l) => l.stage === st)
            return (
              <li key={st} className={i < at ? 'is-done' : i === at ? 'is-now' : 'is-later'}>
                <span className="hero-stage-name">{HERO.result.stages[st]}</span>
                {line && <span className="hero-stage-detail">{line.text}</span>}
                {line?.ms !== undefined && <span className="num hero-stage-ms">{line.ms} ms</span>}
              </li>
            )
          })}
        </ol>
      )
      break
    }
    case 'failed':
      result = <p className="hero-result-line">{phase.reason || HERO.result.failed}</p>
      break
    case 'limit':
      result = <p className="hero-result-line">{savedHold()?.holder ? HERO.result.limitHolder : HERO.result.limit}</p>
      break
    case 'idle':
      break
  }

  return (
    <form className={'hero-input hero-input-' + variant + (chips ? ' has-chips' : '')} onSubmit={submit} noValidate>
      <div className="hero-ask">
        <label className="sr-only" htmlFor={id}>{HERO.inputLabel}</label>
        <input
          id={id}
          ref={inputRef}
          data-open={hero ? 'input' : undefined}
          placeholder={needs ? HERO.placeholderToken : HERO.placeholder}
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="go"
        />
        {hero && <span className="hero-caret" data-open="caret" aria-hidden="true" />}
        {hero && <span className="hero-ask-ring" data-open="ring" aria-hidden="true" />}
        <button className={'btn btn-primary' + (hero ? ' btn-lg' : '')} type="submit" data-open={hero ? 'send' : undefined}>
          {HERO.send}
        </button>
      </div>
      <div className="hero-result" ref={resultRef} data-open={hero ? 'result' : undefined} aria-live="polite">
        {result}
      </div>
      {/* In the hero the stage list takes the chips' place while a tool builds, so the page around it holds still. */}
      {(hero ? phase.phase !== 'building' : chips) && (
        <div className="hero-chips" role="group" aria-label={HERO.chipsLabel} data-tidy-ignore>
          {HERO.chips.map((c) => (
            <button key={c.slug} type="button" className="chip" onClick={() => fillAndAsk(c.sentence)}>
              <span data-label="">{c.label}</span>
            </button>
          ))}
        </div>
      )}
    </form>
  )
}

// Dev only (dropped from the production build): ?state=<phase> renders one build phase with sample values.
function devSample(): BuildPhase | null {
  if (!import.meta.env.DEV || typeof location === 'undefined') return null
  const state = new URLSearchParams(location.search).get('state')
  const now = Date.now()
  const sentence = 'Tell me when a new launch passes 80% to graduation'
  switch (state) {
    case 'matched':
      return { phase: 'matched', sentence: HERO.chips[3].sentence, match: { slug: 'creator-fees', score: 0.9, terms: ['fees', 'launches'] } }
    case 'needs-input':
      return { phase: 'needs-input', sentence: HERO.chips[2].sentence, match: { slug: 'launch-check', score: 0.8, terms: ['check', 'launch'] } }
    case 'no-match':
      return { phase: 'no-match', sentence: 'Write me a poem about cats', near: searchShelf('Write me a poem about cats').filter((m) => m.score >= MATCH_NEAR).slice(0, 3) }
    case 'building':
      return {
        phase: 'building', sentence, stage: 'writing', startedAt: now - 2400,
        log: [
          { at: now - 2400, stage: 'reading', text: 'launch, graduation, 80%', ms: 140 },
          { at: now - 2260, stage: 'data', text: '2 data calls', ms: 610 },
          { at: now - 1650, stage: 'writing', text: 'src/tools/new/launch-80.ts' },
        ],
      }
    case 'live':
      return { phase: 'live', sentence, slug: 'graduation-watch', ms: 8400 }
    case 'failed':
      return { phase: 'failed', sentence, reason: 'checks failed' }
    case 'limit':
      return { phase: 'limit', sentence, resetsAt: now + 3_600_000 }
    default:
      return null
  }
}
