import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { SITE } from '../config.ts'
import { TOKEN as COPY } from '../content/copy.ts'
import { isLaunch, launchpad } from '../data/launchpad.ts'
import { link } from '../tools/lib.ts'
import { Icon, type IconName } from '../ui/icons.tsx'
import { Logo } from '../ui/Logo.tsx'
import { fmtNum, fmtPct, isAddress } from '../ui/format.ts'
import { CopyButton, Tick } from './bits.tsx'
import './sections.css'

type Holders = { count: number; top10Pct: number }

// $ARGYRO: renders nothing at all until SITE.tokenAddress is set at launch. Then: the address, where to buy it, the
// chart and trades (DexScreener's embed, by token address, so it needs no pool id) and what to check before buying.
// Dev only: /?token=0x… previews the section on any launch token (stripped from production builds).
export default function Token() {
  const preview = import.meta.env.DEV ? new URLSearchParams(location.search).get('token') : null
  const address = SITE.tokenAddress ?? (preview && isAddress(preview) ? preview.toLowerCase() : null)
  return address ? <TokenBody address={address} /> : null
}

function TokenBody({ address }: { address: string }) {
  const [holders, setHolders] = useState<Holders>()
  const [indexed, setIndexed] = useState(false) // the launch tools read this token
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
    isLaunch(address).then((y) => live && setIndexed(y))
    const t = setInterval(load, 10_000)
    return () => {
      live = false
      clearInterval(t)
    }
  }, [address])

  const handle = SITE.xUrl?.match(/x\.com\/(\w+)/)?.[1]
  const links: { label: string; href: string; icon?: IconName }[] = [
    { label: COPY.dex, href: link.chart(address) },
    { label: COPY.scan, href: link.rhToken(address) },
    ...(SITE.xUrl ? [{ label: handle ? '@' + handle : 'X', href: SITE.xUrl, icon: 'x' as const }] : []),
    ...(SITE.repoUrl ? [{ label: COPY.github, href: SITE.repoUrl, icon: 'github' as const }] : []),
  ]

  return (
    <section id={COPY.id} className="section">
      <div className="container">
        <div className="sec-token">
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
            <p className="meta sec-token-chain">
              <Logo srcs={['/logos/sources/robinhood-chain.svg']} symbol={COPY.chain} size={14} />
              {COPY.chain}
            </p>
            <div className="sec-token-buy">
              <a href={link.buy(address)} className="btn btn-primary btn-lg" target="_blank" rel="noreferrer">
                {COPY.buy}
                <Icon name="arrow-up-right" size={16} />
              </a>
              <a href={link.pons(address)} className="btn btn-secondary btn-lg" target="_blank" rel="noreferrer">
                {COPY.buyPons}
                <Icon name="arrow-up-right" size={16} />
              </a>
              {indexed && (
                <Link to={link.check(address)} className="btn btn-secondary btn-lg">
                  {COPY.check}
                  <Icon name="arrow-right" size={16} />
                </Link>
              )}
            </div>
            <ul className="sec-token-links">
              {links.map((l) => (
                <li key={l.href}>
                  <a href={l.href} className="chip" target="_blank" rel="noreferrer">
                    {l.icon && <Icon name={l.icon} size={14} />}
                    {l.label}
                    <Icon name="arrow-up-right" size={14} />
                  </a>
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
          </div>
        </div>

        <div className="sec-token-chart">
          <h3>{COPY.chartTitle}</h3>
          <p className="sec-token-note">{COPY.chartSub}</p>
          <div className="sec-token-frame">
            {/* sandbox: the embed may open links in new tabs but never navigate this page */}
            <iframe src={link.chartEmbed(address)} title={COPY.chartFrame} loading="lazy" referrerPolicy="no-referrer"
              sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox" />
          </div>
        </div>

        <div className="sec-token-safe">
          <h3>{COPY.safeTitle}</h3>
          <ul>
            {[...COPY.safe, COPY.legal].map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}
