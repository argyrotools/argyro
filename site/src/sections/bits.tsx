import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import type { Dir } from '../contracts.ts'
import { Icon } from '../ui/icons.tsx'

// Small pieces the sections share: the tick flash on a changing number, a copy button, and a code listing.

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches

// A live number. When the value changes it flashes a 10% wash behind it (in 180 ms, out 400 ms, opacity only).
// Pass money (the raw number) for prices: the wash is then green on a rise and red on a fall. Other numbers flash
// neutral, because green and red mean money direction only.
export function Tick({ value, money, className = '' }: { value: string; money?: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const prev = useRef({ value, money })
  useEffect(() => {
    const was = prev.current
    const el = ref.current
    if (was.value === value || !el) return
    prev.current = { value, money }
    const dir: Dir | undefined =
      money === undefined || was.money === undefined ? undefined : money > was.money ? 'up' : money < was.money ? 'down' : undefined
    if (dir) el.dataset.dir = dir
    else delete el.dataset.dir
    if (reducedMotion()) return
    el.animate([{ opacity: 0 }, { opacity: 1, offset: 0.31 }, { opacity: 0 }], { duration: 580, pseudoElement: '::before' })
  }, [value, money])
  return (
    <span ref={ref} className={'sec-tick num ' + className}>
      {value}
    </span>
  )
}

// Copies text; the icon turns into a check for a moment. With children, they are the visible label.
export function CopyButton({ text, label, done, children }: { text: string; label: string; done?: string; children?: ReactNode }) {
  const [ok, setOk] = useState(false)
  useEffect(() => {
    if (!ok) return
    const t = setTimeout(() => setOk(false), 1600)
    return () => {
      clearTimeout(t)
    }
  }, [ok])
  const copy = () => {
    navigator.clipboard?.writeText(text).then(
      () => setOk(true),
      () => {},
    )
  }
  return (
    <button type="button" className={'btn btn-ghost sec-copy' + (children ? '' : ' sec-copy-icon')} onClick={copy}
      aria-label={children ? undefined : label} data-done={ok || undefined}>
      <Icon name={ok ? 'check' : 'copy'} size={16} />
      {children && <span aria-live="polite">{ok && done ? done : children}</span>}
    </button>
  )
}

// ---------- Code ----------
// A tiny tonal highlighter: strings and numbers bright, keywords and comments dim, the rest body grey.
// Colour stays neutral on purpose: magenta is light from readouts, green and red are money.

type Seg = { t: string; k?: 's' | 'c' | 'k' | 'n' }
const TOKENS =
  /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|('(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`)|\b(import|export|default|const|let|var|function|return|if|else|for|of|in|new|await|async|type|interface|from|as|typeof|extends|null|undefined|true|false|void)\b|\b(\d[\d_]*(?:\.\d+)?)\b/g

export function paint(text: string): Seg[][] {
  const lines: Seg[][] = [[]]
  const push = (t: string, k?: Seg['k']) => {
    t.split('\n').forEach((part, i) => {
      if (i) lines.push([])
      if (part) lines[lines.length - 1].push({ t: part, k })
    })
  }
  let at = 0
  for (const m of text.matchAll(TOKENS)) {
    if (m.index > at) push(text.slice(at, m.index))
    push(m[0], m[1] ? 'c' : m[2] ? 's' : m[3] ? 'k' : 'n')
    at = m.index + m[0].length
  }
  push(text.slice(at))
  if (text.endsWith('\n')) lines.pop()
  return lines
}

export interface CodeLabel {
  from: number // first line index (0-based) the label covers
  to: number // last line index, inclusive
  text: string
}

// A wrap never parts a number from its short unit ("7 d" stays on one line); copies use the source, not this text.
const glue = (t: string) => t.replace(/(\d) (?=[a-z]{1,2}\b)/g, '$1\u00a0')

// Numbered lines from..to (0-based, end exclusive). Long lines wrap with a hanging indent instead of scrolling
// sideways. highlight: line indexes drawn on --surface-3. labels: a margin label above a range, with a bracket.
// more: the lines from this one on sit in one block (.sec-code-more), which the home's swarm pastes in at once.
export function Code({ lines, from = 0, to = lines.length, highlight, labels = [], rowRef, skip, more }: {
  lines: Seg[][]
  from?: number
  to?: number
  highlight?: Set<number>
  labels?: CodeLabel[]
  rowRef?: (i: number, el: HTMLDivElement | null) => void
  skip?: [number, number] // lines folded into one ⋯ row (inclusive); the line numbers show the jump
  more?: number
}) {
  const digits = String(Math.max(to, 1)).length
  const rows: ReactNode[] = []
  const rest: ReactNode[] = []
  for (let i = from; i < Math.min(to, lines.length); i++) {
    if (skip && i >= skip[0] && i <= skip[1]) {
      if (i === skip[0]) {
        rows.push(
          <div key={i} className="sec-code-row sec-code-skip" aria-hidden="true">
            <span className="sec-code-ln" style={{ width: digits + 'ch' }}>⋮</span>
            <span className="sec-code-tx">⋯</span>
          </div>,
        )
      }
      continue
    }
    const segs = lines[i]
    const lead = (segs[0] && !segs[0].k ? /^\s*/.exec(segs[0].t)![0].length : 0) + 2
    const label = labels.find((l) => l.from === i)
    const inLabel = labels.some((l) => i >= l.from && i <= l.to)
    ;(more !== undefined && i >= more ? rest : rows).push(
      <Fragment key={i}>
        {label && (
          <div className="sec-code-label" aria-hidden="true">
            <span>{label.text}</span>
          </div>
        )}
        <div ref={rowRef ? (el) => rowRef(i, el) : undefined} className="sec-code-row" data-hl={highlight?.has(i) || undefined}
          data-bracket={inLabel || undefined}>
          <span className="sec-code-ln" style={{ width: digits + 'ch' }}>{i + 1}</span>
          <span className="sec-code-tx" style={{ paddingLeft: lead + 'ch', textIndent: -lead + 'ch' }}>
            {segs.length ? segs.map((s, j) => (s.k ? <span key={j} className={'sec-k-' + s.k}>{glue(s.t)}</span> : glue(s.t))) : ' '}
          </span>
        </div>
      </Fragment>,
    )
  }
  return (
    <div className="sec-code mono">
      {rows}
      {rest.length > 0 && <div className="sec-code-more">{rest}</div>}
    </div>
  )
}

// The line range of a bracketed block that opens on line `start` ({…}, […] or (…)): start..end inclusive.
// Known limit: counts brackets outside strings and line comments; good for the tidy seed files, not a parser.
export function blockEnd(lines: string[], start: number): number {
  let depth = 0
  let opened = false
  for (let i = start; i < lines.length; i++) {
    const s = lines[i].replace(/\/\/.*$/, '').replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`/g, '')
    for (const ch of s) {
      if ('{[('.includes(ch)) {
        depth++
        opened = true
      } else if ('}])'.includes(ch)) depth--
    }
    if (opened && depth <= 0) return i
  }
  return lines.length - 1
}

export const findLine = (lines: string[], re: RegExp, from = 0) => {
  for (let i = from; i < lines.length; i++) if (re.test(lines[i])) return i
  return -1
}
