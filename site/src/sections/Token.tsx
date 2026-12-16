import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { SITE } from '../config.ts'
import { TOKEN as COPY } from '../content/copy.ts'
import { launchpad } from '../data/launchpad.ts'
import { link } from '../tools/lib.ts'
import { Icon } from '../ui/icons.tsx'
import { fmtNum, fmtPct, isAddress } from '../ui/format.ts'
import { CopyButton, Tick } from './bits.tsx'
import './sections.css'

type Holders = { count: number; top10Pct: number }

// $ARGYRO: renders nothing at all until SITE.tokenAddress is set at launch.
// Dev only: /?token=0x… previews the section on any launch token (stripped from production builds).
export default function Token() {
  const preview = import.meta.env.DEV ? new URLSearchParams(location.search).get('token') : null
  const address = SITE.tokenAddress ?? (preview && isAddress(preview) ? preview.toLowerCase() : null)
  return address ? <TokenBody address={address} /> : null
}

function TokenBody({ address }: { address: string }) {
  const [holders, setHolders] = useState<Holders>()
  useEffect(() => {
    let live = true
    const load = () => {
      launchpad<Holders>(`/api/tokens/${address}/holders?limit=20`, 10_000).then(
        (h) => {
          if (live && Number.isFinite(h.count)) setHolders({ count: h.count, top10Pct: h.top10Pct })
        },
        () => {},
      )
    }
    load()
    const t = setInterval(load, 10_000)
    return () => {
      live = false
      clearInterval(t)
    }
  }, [address])

  const links = [
    { label: COPY.check, href: '/t/launch-check?token=' + address, internal: true },
    { label: COPY.chart, href: link.chart(address) },
    { label: COPY.explorer, href: link.rhToken(address) },
  ]

  return (
    <section id={COPY.id} className="section">
      <div className="container sec-token">
        <div className="sec-token-main">
          <div className="section-head">
            <h2>{COPY.title}</h2>
            <p>{COPY.sub}</p>
          </div>
          <p className="meta">{COPY.stats.contract}</p>
          <div className="sec-token-ca">
            <span className="mono">{address}</span>
            <CopyButton text={address} label={COPY.copy} done={COPY.copied}>{COPY.copy}</CopyButton>
          </div>
          <ul className="sec-token-links">
            {links.map((l) => (
              <li key={l.href}>
                {l.internal ? (
                  <Link to={l.href} className="btn btn-secondary">
                    {l.label}
                    <Icon name="arrow-right" size={16} />
                  </Link>
                ) : (
                  <a href={l.href} className="btn btn-secondary" target="_blank" rel="noreferrer">
                    {l.label}
                    <Icon name="arrow-up-right" size={16} />
                  </a>
                )}
              </li>
            ))}
          </ul>
        </div>
        <div className="sec-token-side">
          <dl className="panel sec-token-stats">
            <div>
              <dt className="meta">{COPY.stats.holders}</dt>
              <dd>{holders && <Tick value={fmtNum(holders.count)} />}</dd>
            </div>
            <div>
              <dt className="meta">{COPY.stats.top10}</dt>
              <dd>
                {holders && <Tick value={fmtPct(holders.top10Pct, 1)} />}
                {holders && (
                  <span className="sec-kit-bar" aria-hidden="true">
                    <span style={{ transform: `scaleX(${Math.min(1, holders.top10Pct / 100)})` }} />
                  </span>
                )}
              </dd>
            </div>
          </dl>
          <p className="sec-token-legal meta">{COPY.legal}</p>
        </div>
      </div>
    </section>
  )
}
