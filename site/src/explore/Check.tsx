import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { SITE } from '../config.ts'
import { isLaunch } from '../data/launchpad.ts'
import { KindGlyph } from '../tools/parts.tsx'
import { getTool } from '../tools/registry.ts'
import { ToolView } from '../tools/ToolView.tsx'
import { Icon } from '../ui/icons.tsx'
import { EX_CHECK } from './copy.ts'
import './explore.css'

// /token: three launch tools running side by side. The two token tools read $ARGYRO once SITE.tokenAddress is set and
// the indexer has it as a launch; otherwise (before launch, or a token launched straight into a pool) their own default,
// the launch closest to graduating.
const SLUGS = ['launch-check', 'top-holders', 'graduation-watch'] as const
const TOKEN_TOOLS = new Set<string>(['launch-check', 'top-holders'])

export default function Check() {
  const token = SITE.tokenAddress
  const [indexed, setIndexed] = useState<boolean>()
  useEffect(() => {
    if (!token) return
    let live = true
    isLaunch(token).then((y) => live && setIndexed(y))
    return () => {
      live = false
    }
  }, [token])
  const address = token && indexed ? token : undefined
  const waiting = !!token && indexed === undefined // a moment, so the tools start once, on the right token
  return (
    <section id={EX_CHECK.id} className="section">
      <div className="container">
        <div className="section-head">
          <h2>{EX_CHECK.title}</h2>
          <p>{address ? EX_CHECK.subToken : EX_CHECK.sub}</p>
        </div>
        <div className="ex-check">
          {!waiting && SLUGS.map((slug) => {
            const def = getTool(slug)
            if (!def) return null
            const input = TOKEN_TOOLS.has(slug) ? address : undefined
            return (
              <article key={slug} className="ex-check-card">
                <Link to={'/t/' + slug + (input ? '?token=' + input : '')} className="ex-check-name">
                  <KindGlyph kind={def.readout} />
                  <span>{def.name}</span>
                  <Icon name="arrow-right" size={16} />
                </Link>
                <ToolView slug={slug} input={input} variant="compact" inkHeight={def.readout === 'ring' ? 176 : undefined} />
              </article>
            )
          })}
        </div>
      </div>
    </section>
  )
}
