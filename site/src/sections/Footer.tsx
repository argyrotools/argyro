import { Link } from 'react-router-dom'
import { SITE } from '../config.ts'
import { FOOTER, NAV } from '../content/copy.ts'
import { EX_FOOTER } from '../explore/copy.ts'
import { BuilderInput } from '../hero/BuilderInput.tsx'
import { Icon } from '../ui/icons.tsx'
import './sections.css'

// Ask again without scrolling up, then the links and the data and legal lines. No wordmark, no CTA card.
export default function Footer() {
  const follow = [
    SITE.xUrl && { label: NAV.x, href: SITE.xUrl, icon: 'x' as const },
    SITE.repoUrl && { label: NAV.github, href: SITE.repoUrl, icon: 'github' as const },
  ].filter((f) => !!f)
  return (
    <footer className="sec-footer">
      <div className="container">
        <div className="sec-footer-ask">
          <h3>{FOOTER.ask}</h3>
          <div className="sec-footer-input">
            <BuilderInput variant="compact" chips />
          </div>
        </div>
        <div className="sec-footer-cols" data-follow={follow.length ? '' : undefined}>
          <div className="sec-footer-brand">
            <Link to="/" className="sec-nav-brand">
              <img src="/brand/mark.svg" width={22} height={22} alt="" />
              <span>{NAV.home}</span>
            </Link>
            <p>{FOOTER.tagline}</p>
          </div>
          {EX_FOOTER.groups.map((g) => (
            <nav key={g.title} className="sec-footer-group" aria-label={g.title}>
              <h4>{g.title}</h4>
              <ul>
                {g.links.map((l) => (
                  <li key={l.href}>
                    <Link to={l.href}>{l.label}</Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
          {follow.length > 0 && (
            <nav className="sec-footer-group" aria-label={FOOTER.follow}>
              <h4>{FOOTER.follow}</h4>
              <ul>
                {follow.map((f) => (
                  <li key={f.href}>
                    <a href={f.href} target="_blank" rel="noreferrer">
                      <Icon name={f.icon} size={16} />
                      {f.label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          )}
        </div>
        <div className="sec-footer-base meta">
          <p>{FOOTER.data}</p>
          <p>{FOOTER.legal}</p>
          <p>{FOOTER.copyright}</p>
        </div>
      </div>
    </footer>
  )
}
