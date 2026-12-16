import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { SITE } from '../config.ts'
import { FAQ as COPY } from '../content/copy.ts'
import './sections.css'

// Words in the answers that name a place on the site become links to it. The copy itself is unchanged.
// The FAQ sits under the build trace on /how, so "above" stays true.
const PLACES: [string, string][] = [
  ['open the shelf', '/tools'],
  ['the soon board', '/token#soon'],
  ['the build trace above', '/how#how'],
]

function linked(text: string) {
  const out: ReactNode[] = []
  let rest = text
  for (;;) {
    const hits = PLACES.map(([p, href]) => ({ i: rest.indexOf(p), p, href })).filter((h) => h.i >= 0)
    if (!hits.length) break
    const h = hits.sort((a, b) => a.i - b.i)[0]
    out.push(rest.slice(0, h.i), <Link key={out.length} to={h.href}>{h.p}</Link>)
    rest = rest.slice(h.i + h.p.length)
  }
  out.push(rest)
  return out
}

// Eight plain answers, all visible: two columns of four at 1280+.
export default function Faq() {
  return (
    <section id={COPY.id} className="section">
      <div className="container">
        <div className="section-head">
          <h2>{COPY.title}</h2>
        </div>
        <div className="sec-faq">
          {COPY.items.map((it) => (
            <div key={it.q} className="sec-faq-item">
              <h3>{it.q}</h3>
              <p>{linked(SITE.repoUrl && 'repo' in it ? it.repo : SITE.buildsOpen && 'open' in it ? it.open : it.a)}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
