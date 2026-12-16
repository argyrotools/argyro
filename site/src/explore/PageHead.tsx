import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { BREAKPOINTS, mq } from '../config.ts'
import { openingMode, reducedMotion } from '../hero/opening.ts'
import { PlateField, type FieldLayout } from '../hero/PlateField.tsx'
import { Swarm } from '../swarm/engine.ts'
import { headPlan } from '../swarm/plans.ts'
import { useTitle } from '../tools/parts.tsx'
import { Icon, type IconName } from '../ui/icons.tsx'
import { EX_FACTS, type PageCopy } from './copy.ts'
import '../hero/hero.css'
import './explore.css'

// The head of an explore page: a centred title, the lead, four facts (none on /token), two buttons (the primary carries
// the arrow, as on the home), then a band of the field (live glass plates, one switched on) standing on the line where
// the page's sections begin.
// The band is the hero's own PlateField on shallower layouts: every plate is a real tool on real data.
// On load the agent swarm builds the head (title, lead, facts, buttons) and leaves; scrolling finishes it at once.

type Size = FieldLayout['name']

// Plate geometry per band (plane px, the stage scaled by width). Far row first, then the near row; `newest` is the
// lit plate, centred under the buttons. Gaps, sizes and thicknesses vary so the band never reads as a keyboard.
const slot = (x: number, y: number, w: number, h: number, t: number, row: number) => ({ x, y, w, h, t, row })

const DESK: FieldLayout = {
  name: 'desk',
  stage: { w: 1440, h: 300, persp: 1500, originY: '-60%' },
  plane: { left: -240, top: -700, width: 1920, height: 1000, tilt: 52 },
  rows: [{ opacity: 0.72, depth: 0.9 }, { opacity: 1, depth: 0.2 }],
  slots: [
    slot(40, 600, 330, 165, 10, 0), slot(420, 588, 300, 178, 14, 0), slot(770, 604, 350, 160, 9, 0),
    slot(1190, 592, 320, 172, 12, 0), slot(1580, 600, 340, 165, 11, 0),
    slot(-60, 785, 340, 190, 16, 1), slot(340, 800, 300, 175, 11, 1), slot(760, 770, 400, 205, 18, 1),
    slot(1210, 795, 320, 182, 13, 1), slot(1600, 780, 360, 195, 12, 1),
  ],
  newest: 7,
  far: 0,
  tools: [],
  lift: -6,
  slide: 0,
}

const TAB: FieldLayout = {
  name: 'tab',
  stage: { w: 1024, h: 260, persp: 1200, originY: '-60%' },
  plane: { left: -180, top: -640, width: 1384, height: 900, tilt: 50 },
  rows: [{ opacity: 0.66, depth: 0.9 }, { opacity: 1, depth: 0.2 }],
  slots: [
    slot(-20, 562, 300, 150, 10, 0), slot(340, 550, 290, 162, 13, 0), slot(690, 564, 310, 148, 9, 0), slot(1060, 552, 300, 158, 12, 0),
    slot(40, 726, 330, 170, 14, 1), slot(500, 712, 380, 190, 17, 1), slot(960, 728, 330, 168, 12, 1),
  ],
  newest: 5,
  far: 0,
  tools: [],
  lift: -6,
  slide: 0,
}

const PHONE: FieldLayout = {
  name: 'phone',
  stage: { w: 390, h: 230, persp: 800, originY: '-50%', cover: true },
  plane: { left: -117, top: -370, width: 624, height: 600, tilt: 48 },
  rows: [{ opacity: 0.7, depth: 0.8 }, { opacity: 1, depth: 0 }],
  slots: [
    slot(-6, 310, 180, 112, 8, 0), slot(222, 300, 180, 122, 10, 0), slot(450, 312, 180, 112, 9, 0),
    slot(-40, 450, 200, 128, 10, 1), slot(204, 438, 216, 140, 12, 1), slot(464, 452, 200, 128, 11, 1),
  ],
  newest: 4,
  far: 0,
  tools: [],
  lift: -6,
  slide: 0,
}

const LAYOUTS: Record<Size, FieldLayout> = { desk: DESK, tab: TAB, phone: PHONE }

// Slug per slot for each band size; the lit slug sits at that layout's `newest` index.
export type BandOrder = Record<Size, string[]>

const pick = (): Size =>
  matchMedia(mq(BREAKPOINTS.laptop)).matches ? 'desk' : matchMedia(mq(BREAKPOINTS.tablet)).matches ? 'tab' : 'phone'

function useSize() {
  const [size, setSize] = useState(pick)
  useEffect(() => {
    const queries = [matchMedia(mq(BREAKPOINTS.laptop)), matchMedia(mq(BREAKPOINTS.tablet))]
    const sync = () => setSize(pick())
    for (const q of queries) q.addEventListener('change', sync)
    return () => {
      for (const q of queries) q.removeEventListener('change', sync)
    }
  }, [])
  return size
}

// A button-styled link: in-app paths and #anchors through the router, anything else in a new tab.
export function ActionLink({ href, className, icon, children }: { href: string; className: string; icon?: IconName; children: ReactNode }) {
  const body = (
    <>
      {icon === 'x' && <Icon name="x" size={16} />}
      <span data-label="">{children}</span>
      {icon && icon !== 'x' && <Icon name={icon} size={18} />}
    </>
  )
  return /^https?:/.test(href) ? (
    <a href={href} className={className} target="_blank" rel="noreferrer">{body}</a>
  ) : (
    <Link to={href} className={className}>{body}</Link>
  )
}

export function PageHead({ copy, order, secondary, mark, note, facts = EX_FACTS }: {
  copy: PageCopy
  order: BandOrder
  secondary?: { label: string; href: string; icon?: IconName }
  mark?: ReactNode // leads the title's first line (the token page's glass A beside its ticker)
  note?: string // one small line under the buttons (the token page's legal line)
  facts?: readonly string[] // the chips under the lead; the token page passes none (they describe the tools, not it)
}) {
  useTitle(copy.title)
  const size = useSize()
  const head = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const el = head.current
    if (!el || reducedMotion()) return
    const open = openingMode()
    const freeze = open.mode === 'freeze' ? open.at : null
    const seed = Number(new URLSearchParams(location.search).get('seed')) || (freeze !== null ? 1 : 1 + Math.floor(Math.random() * 2 ** 30))
    const s = new Swarm({ phone: !matchMedia(mq(BREAKPOINTS.tablet)).matches, freeze, seed, keepers: false, explore: true })
    s.build(headPlan(el))
    return () => {
      s.destroy()
    }
  }, [])
  const layout = LAYOUTS[size]
  const slugs = order[size]
  const two: { label: string; href: string; icon?: IconName } = secondary ?? copy.secondary
  return (
    <header className="ex-head" ref={head}>
      <div className="container ex-head-copy">
        <h1>
          {copy.h1.map((line, i) => (
            <span key={i} className="ex-h1-line">
              {i === 0 && mark}
              {(i ? ' ' : '') + line}
            </span>
          ))}
        </h1>
        <p className="ex-lead">{copy.lead}</p>
        {facts.length > 0 && (
          <ul className="ex-facts">
            {facts.map((f) => (
              <li key={f} className="ex-fact">{f}</li>
            ))}
          </ul>
        )}
        <div className="ex-actions">
          <ActionLink href={copy.primary.href} className="btn btn-primary btn-lg" icon="arrow-right">{copy.primary.label}</ActionLink>
          <ActionLink href={two.href} className="btn btn-secondary btn-lg" icon={two.icon}>{two.label}</ActionLink>
        </div>
        {note && <p className="ex-note meta">{note}</p>}
      </div>
      <div className={'ex-band ex-band-' + size}>
        <PlateField key={size} layout={layout} order={slugs} lit={slugs[layout.newest]} n={0} label={copy.band}
          building={null} />
        <div className="ex-band-fade" aria-hidden="true" />
      </div>
    </header>
  )
}
