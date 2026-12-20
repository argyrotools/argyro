import { Link } from 'react-router-dom'
import { SITE } from '../config.ts'
import { SOON as COPY } from '../content/copy.ts'
import { Icon } from '../ui/icons.tsx'
import './sections.css'

// Where each Live item works on this site today, in the order of SOON.items. The second one is the home's builder;
// the last, the holder sign-in under it.
const PROOF = ['/tools', '/', '/t/launch-race', '/feed', '/t/launch-flow', '/', '/']

// The release train: Live first (each one a link to where it works now), then Soon. 2 columns of 8 at 1280+.
export default function Soon() {
  const items = COPY.items.map((it) => (SITE.buildsOpen && it.builds ? { ...it, status: 'live' as const } : it)).sort((a, b) => (a.status === b.status ? 0 : a.status === 'live' ? -1 : 1))
  let live = 0
  return (
    <section id={COPY.id} className="section">
      <div className="container">
        <div className="section-head">
          <h2>{COPY.title}</h2>
          <p>{COPY.sub}</p>
        </div>
        <ul className="sec-soon">
          {items.map((it) => {
            const isLive = it.status === 'live'
            const to = isLive ? PROOF[live++] : undefined
            const body = (
              <>
                {isLive ? <span className="pill pill-live">{COPY.live}</span> : <span className="pill pill-soon">{COPY.soon}</span>}
                <span className="sec-soon-text">{it.text}</span>
                {to && <Icon name="arrow-right" size={18} />}
              </>
            )
            return (
              <li key={it.text} className="sec-soon-row" data-status={it.status}>
                {to ? <Link to={to} className="sec-soon-link">{body}</Link> : body}
              </li>
            )
          })}
        </ul>
      </div>
    </section>
  )
}
