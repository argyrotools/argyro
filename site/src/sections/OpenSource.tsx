import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import licenceText from '/LICENSE?raw'
import { SITE } from '../config.ts'
import { SOURCE as COPY } from '../content/copy.ts'
import { getTool } from '../tools/registry.ts'
import { toolSource } from '../tools/runtime.ts'
import { Icon } from '../ui/icons.tsx'
import { Code, CopyButton, blockEnd, findLine, paint, type CodeLabel } from './bits.tsx'
import './sections.css'

// The site's code as it is: Vite lists these files at build time, so the tree can never drift from the real source.
const PATHS = Object.keys(
  import.meta.glob(
    ['/src/**/*.{ts,tsx,css}', '/index.html', '/package.json', '/README.md', '/LICENSE', '/vite.config.ts', '/tsconfig.json'],
    { query: '?raw' },
  ),
).map((p) => p.slice(1))

const ANATOMY_SLUG = 'launch-flow'
const ANATOMY_FILE = 'src/tools/seed/launch-flow.ts'
// Margin labels on the anatomy.
const MARGIN = { name: 'Name and question', calls: 'Data it may call', cadence: 'How often', readout: 'How it draws', run: 'run()' }
const files = (n: number) => (n === 1 ? '1 file' : n + ' files')
const copyLabel = (cmd: string) => 'Copy ' + cmd

// ---------- The tree ----------
// Folders on the way to the seed tools are open; every other folder is one line with its file count. The seed tools
// and the repo root list their files; other open folders fold their loose files into one line.
type Dir = { dirs: Map<string, Dir>; files: string[] }
type Row = { glyph: string; name: string; note?: string; href?: string; current?: boolean }
const OPEN = new Set(['', 'src', 'src/tools', 'src/tools/seed'])
const LIST_FILES = new Set(['', 'src/tools/seed'])

function treeRows(paths: string[]): Row[] {
  const root: Dir = { dirs: new Map(), files: [] }
  for (const p of paths) {
    const parts = p.split('/')
    let d = root
    for (const part of parts.slice(0, -1)) {
      if (!d.dirs.has(part)) d.dirs.set(part, { dirs: new Map(), files: [] })
      d = d.dirs.get(part)!
    }
    d.files.push(parts[parts.length - 1])
  }
  const count = (d: Dir): number => d.files.length + [...d.dirs.values()].reduce((s, x) => s + count(x), 0)
  const byName = (a: string, b: string) => a.localeCompare(b, 'en', { sensitivity: 'base' })
  const rows: Row[] = []
  const walk = (d: Dir, path: string, indent: string) => {
    type Entry = { name: string; dir?: Dir; group?: number }
    const entries: Entry[] = [...d.dirs.keys()].sort(byName).map((name) => ({ name, dir: d.dirs.get(name) }))
    if (LIST_FILES.has(path)) entries.push(...[...d.files].sort(byName).map((name) => ({ name })))
    else if (d.files.length) entries.push({ name: '', group: d.files.length })
    entries.forEach((e, i) => {
      const last = i === entries.length - 1
      const glyph = indent + (last ? '└── ' : '├── ')
      const full = path ? path + '/' + e.name : e.name
      if (e.group) rows.push({ glyph, name: files(e.group), note: '' })
      else if (e.dir && OPEN.has(full)) {
        rows.push({ glyph, name: e.name + '/' })
        walk(e.dir, full, indent + (last ? '    ' : '│   '))
      } else if (e.dir) rows.push({ glyph, name: e.name + '/', note: files(count(e.dir)) })
      else {
        const slug = path === 'src/tools/seed' ? e.name.replace(/\.tsx?$/, '') : ''
        rows.push({ glyph, name: e.name, href: slug && getTool(slug) ? '/t/' + slug : undefined, current: full === ANATOMY_FILE })
      }
    })
  }
  walk(root, '', '')
  return rows
}

// ---------- The anatomy ----------
// The real file from the meta block to the line run() opens on, with five margin labels found by matching lines.
function anatomy(src: string) {
  const text = src.split('\n')
  const at = (re: RegExp) => findLine(text, re)
  const slug = at(/^\s*slug\s*:/)
  const run = at(/^\s*(async\s+)?run\s*[(:]/)
  const from = slug > 0 ? slug - 1 : 0
  const to = Math.min(text.length, (run >= 0 ? run : from + 30) + 1)
  const labels: CodeLabel[] = []
  const add = (line: number, end: number, label: string) => {
    if (line >= from && line < to) labels.push({ from: line, to: Math.max(line, Math.min(end, to - 1)), text: label })
  }
  const name = at(/^\s*name\s*:/)
  add(name, Math.max(name, at(/^\s*ask\s*:/)), MARGIN.name)
  const calls = at(/^\s*calls\s*:/)
  if (calls >= 0) add(calls, blockEnd(text, calls), MARGIN.calls)
  const cadence = at(/^\s*cadenceMs\s*:/)
  add(cadence, cadence, MARGIN.cadence)
  const readout = at(/^\s*readout\s*:/)
  add(readout, readout, MARGIN.readout)
  // The lines between the last labelled part and run() (keywords, version, author, file) fold into one ⋯ row, so
  // the snippet stays about as tall as the tree and the run column beside it.
  const last = Math.max(-1, ...labels.map((l) => l.to))
  const skip: [number, number] | undefined = run > last + 2 && last >= from ? [last + 1, run - 1] : undefined
  add(run, run, MARGIN.run)
  return { lines: paint(src), from, to, labels: labels.sort((a, b) => a.from - b.from), skip }
}

export default function OpenSource() {
  const rows = useMemo(() => treeRows(PATHS), [])
  const [src, setSrc] = useState('')
  useEffect(() => {
    let live = true
    toolSource(ANATOMY_SLUG).then((t) => {
      if (live) setSrc(t)
    })
    return () => {
      live = false
    }
  }, [])
  const code = useMemo(() => (src ? anatomy(src) : null), [src])
  // The licence as it ships, first three paragraphs: the name, the copyright line and the grant.
  const licence = useMemo(() => licenceText.split(/\n\s*\n/).slice(0, 3).map((p) => p.replace(/\s*\n\s*/g, ' ')), [])

  return (
    <section id={COPY.id} className="section">
      <div className="container">
        <div className="section-head">
          <h2>{COPY.title}</h2>
          <p>{SITE.repoUrl ? COPY.subWithRepo : COPY.subNoRepo}</p>
        </div>
        <div className="sec-src">
          <div className="sec-src-col">
            <h3 className="sec-col-title">{COPY.tree}</h3>
            <div className="panel sec-tree mono" role="list">
              {rows.map((r, i) => (
                <div key={i} className="sec-tree-row" role="listitem" data-current={r.current || undefined}>
                  <span className="sec-tree-glyph" aria-hidden="true">{r.glyph}</span>
                  {r.href ? <Link to={r.href} className="sec-tree-name">{r.name}</Link> : <span className="sec-tree-name">{r.name}</span>}
                  {r.note && <span className="sec-tree-note">{r.note}</span>}
                </div>
              ))}
            </div>
          </div>

          <div className="sec-src-col">
            <h3 className="sec-col-title">{COPY.anatomy}</h3>
            <div className="panel sec-anatomy">
              <div className="sec-panel-bar mono">
                <Link to={'/t/' + ANATOMY_SLUG}>{ANATOMY_FILE}</Link>
              </div>
              {code && <Code lines={code.lines} from={code.from} to={code.to} labels={code.labels} skip={code.skip} />}
            </div>
          </div>

          <div className="sec-src-col">
            <h3 className="sec-col-title">{COPY.run}</h3>
            <div className="panel sec-run mono">
              {COPY.commands.map((c) => (
                <div key={c} className="sec-run-row">
                  <span className="sec-run-prompt" aria-hidden="true">$</span>
                  <span className="sec-run-cmd">{c}</span>
                  <CopyButton text={c} label={copyLabel(c)} />
                </div>
              ))}
            </div>
            <p className="sec-run-note">{COPY.runNote}</p>
            <div className="sec-licence">
              <h3 className="sec-col-title">{COPY.licence}</h3>
              <p className="sec-licence-line">{COPY.licenceLine}</p>
              <div className="panel sec-licence-text mono">
                {licence.map((p) => <p key={p}>{p}</p>)}
              </div>
            </div>
            <div className="sec-run-repo">
              {SITE.repoUrl ? (
                <a className="btn btn-secondary btn-lg" href={SITE.repoUrl} target="_blank" rel="noreferrer">
                  <Icon name="github" size={18} />
                  {COPY.github}
                </a>
              ) : (
                <span className="pill pill-soon">{COPY.repoSoon}</span>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
