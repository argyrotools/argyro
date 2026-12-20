import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { SITE } from '../config.ts'
import { HOME, SOON, TOKEN } from '../content/copy.ts'
import type { BuildPhase, BuildStage } from '../contracts.ts'
import { launchpad } from '../data/launchpad.ts'
import { BuilderInput } from '../hero/BuilderInput.tsx'
import { HoldBar } from '../hero/HoldBar.tsx'
import { EASE_IN_OUT, EASE_OUT, plateParts, reducedMotion, useOpening, type Extra } from '../hero/opening.ts'
import { PlateField, swapInto } from '../hero/PlateField.tsx'
import { blockEnd, Code, CopyButton, findLine, paint, Tick } from '../sections/bits.tsx'
import type { B1 } from '../swarm/engine.ts'
import { binding } from '../swarm/look.ts'
import { TOOLS } from '../tools/registry.ts'
import { link } from '../tools/lib.ts'
import { toolSource, useTool } from '../tools/runtime.ts'
import { Logo } from '../ui/Logo.tsx'
import { fill, fmtNum, fmtPct, fmtUtc, shortAddr } from '../ui/format.ts'
import { Icon } from '../ui/icons.tsx'
import { CLUSTER, CLUSTER_PHONE, LIST, ROW } from './fields.ts'

// The four chapter stages. Each carries a live object (plates, a real file, the soon board); the agent swarm
// (src/swarm/) builds them. Chapter 01 opens with argyro building a tool for real (B1, the opening).

export interface ChapterProps {
  active: boolean
  phone: boolean
  layoutKey: string // changes when the screen is re-laid out: acts measure their targets again
}

const C = HOME.chapters

// br: on a desk the split chapters break right before the accent, so the accented phrase reads as one line.
function Headline({ h, n = 0, br = false }: { h: { lead: string; accent: string; tail: string }; n?: number; br?: boolean }) {
  return (
    <>
      {fill(h.lead, { n })}
      {br && <br />}
      <em className="home-accent">{fill(h.accent, { n })}</em>
      {fill(h.tail, { n })}
    </>
  )
}

// The approved glass A, cropped to the letter; its black ground melts into the page.
export function Glyph() {
  return (
    <span className="home-glyph" aria-hidden="true">
      <img src="/brand/logo-1024.webp" alt="" width={1024} height={1024} decoding="async" />
      <span className="home-glyph-sheen"><i /></span>
    </span>
  )
}

function Primary({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="btn btn-primary btn-lg home-btn" data-act="primary">
      <span className="home-btn-glow" aria-hidden="true" />
      <span data-label="">{children}</span>
      <Icon name="arrow-right" size={18} />
    </Link>
  )
}

function Secondary({ to, href, children }: { to?: string; href?: string; children: ReactNode }) {
  return to ? (
    <Link to={to} className="btn btn-secondary btn-lg home-btn" data-act="secondary"><span data-label="">{children}</span></Link>
  ) : (
    <a href={href} className="btn btn-secondary btn-lg home-btn" data-act="secondary" target="_blank" rel="noreferrer">
      <span data-label="">{children}</span>
      <Icon name="arrow-up-right" size={18} />
    </a>
  )
}

// ---------- 01 Ask ----------

// The rest of the screen switches on from `from` (ms on the opening's clock, from the lit plate's switch-on), outward
// from the lit plate, the farthest `spread` ms later. Each backdrop plate's glass flares to `flare` as it switches on
// and settles to its own light over `flareDur`; the shelf's other plates (built by their own agents meanwhile) only
// flare, to `flareShelf`, so the plate the question lit stays the brightest thing on the shelf.
const WAKE = { from: -60, spread: 340, msPerPx: 0.34, dim: 0.3, dur: 320, stroke: 340, flare: 0.85, flareShelf: 0.4, flareDur: 1500 }
const DEMO = { slug: 'launch-race', sentence: HOME.demo }

export function ChAsk({ phone, play, b1, onNext, onShelf }: ChapterProps & {
  play: boolean
  b1: { current: B1 | null } // the opening, handed to the swarm: argyro runs it
  onNext: () => void
  onShelf: (order: string[]) => void // the home's backdrop leaves these tools to the shelf
}) {
  const root = useRef<HTMLDivElement>(null)
  const demo = useTool(DEMO.slug)
  const layout = phone ? ROW : LIST
  const [field, setField] = useState<{ order: string[]; lit: string; input?: string; n: number }>(() => ({ order: layout.tools, lit: DEMO.slug, n: 0 }))

  // On the opening's clock, from argyro's click: the box shows focus until the press; every other plate on screen
  // waits in standby and switches on in a wave that runs outward from the plate the question lights (the backdrop:
  // glass up and a magenta flare, the first stroke, the numbers; the shelf: the flare); the glass A catches the light
  // once. Opacity and transform only, on each plate's own layers; every read comes first.
  const extra: Extra = (add, { T, press, end }) => {
    const pane = root.current
    if (!pane) return
    const ring = pane.querySelector('[data-open="ring"]')
    const f = (ms: number) => Math.min(1, Math.max(0, ms / end))
    if (ring) {
      add(ring, [
        { opacity: 0, offset: 0 },
        { opacity: 1, offset: f(90) },
        { opacity: 1, offset: f(press + 40) },
        { opacity: 0, offset: f(press + 200) },
        { opacity: 0, offset: 1 },
      ], { duration: end, fill: 'both' })
    }
    const lit = pane.querySelector('[data-newest] .hero-face')?.getBoundingClientRect()
    if (lit) {
      const k = pane.getBoundingClientRect().width / (pane.offsetWidth || 1) || 1
      const cx = lit.left + lit.width / 2
      const cy = lit.top + lit.height / 2
      const opacity = (x: HTMLElement) => [x, Number(getComputedStyle(x).opacity)] as const
      const wave = [...document.querySelectorAll<HTMLElement>('.home-back [data-slug], .home-ch-ask [data-slug]:not([data-newest])')]
        .map((slot) => {
          const r = slot.querySelector('.hero-face')?.getBoundingClientRect()
          const p = plateParts(slot)
          const back = !!slot.closest('.home-back')
          return r && {
            at: T.on + WAKE.from + Math.min(WAKE.spread, (Math.hypot(r.left + r.width / 2 - cx, r.top + r.height / 2 - cy) / k) * WAKE.msPerPx),
            back,
            body: back ? p.body.map(opacity) : [],
            lit: p.lit.map(opacity),
            p,
            words: back ? slot.querySelectorAll('.hero-pl-nums, .hero-pl-time') : [],
          }
        })
      for (const w of wave) {
        if (!w) continue
        const { at, p } = w
        for (const [part, o] of w.body) add(part, { opacity: [o * WAKE.dim, o] }, { delay: at, duration: WAKE.dur, easing: EASE_OUT })
        for (const [l, o] of w.lit) {
          add(l, [{ opacity: 0, easing: EASE_OUT }, { opacity: w.back ? WAKE.flare : WAKE.flareShelf, offset: 0.2, easing: EASE_IN_OUT }, { opacity: o }],
            { delay: at, duration: WAKE.flareDur })
        }
        if (w.back && p.ink && p.inkIn) {
          const o = { delay: at + 60, duration: WAKE.stroke, easing: EASE_IN_OUT }
          add(p.ink, { transform: ['translateX(calc(-100% - 4px))', 'translateX(0)'] }, o)
          add(p.inkIn, { transform: ['translateX(calc(100% + 4px))', 'translateX(0)'] }, o)
        }
        for (const x of w.words) add(x, { opacity: [0, 1] }, { delay: at + 140, duration: 220, easing: EASE_OUT })
      }
    }
    const sheen = pane.querySelector('.home-glyph-sheen')
    const band = sheen?.querySelector('i')
    if (sheen && band) {
      add(sheen, [{ opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }], { delay: T.on - 120, duration: 900 })
      add(band, { transform: ['translateX(-160%) skewX(-18deg)', 'translateX(320%) skewX(-18deg)'] },
        { delay: T.on - 120, duration: 900, easing: EASE_IN_OUT })
    }
  }

  useOpening(root, { phone, sentence: play ? HOME.demo : '', hasData: !!demo.reading, b1, extra })

  // No opening (reduced motion, or the visit starts on another chapter): its end state, the sentence asked.
  useLayoutEffect(() => {
    const input = root.current?.querySelector<HTMLInputElement>('[data-open="input"]')
    if (input && (!play || reducedMotion())) input.value = HOME.demo
  }, [play])

  useEffect(() => {
    onShelf(field.order)
  }, [field.order, onShelf])

  // While a sentence builds, the newest plate is outlined step by step; the finished tool takes its place.
  const [building, setBuilding] = useState<BuildStage | null>(null)
  const onPhase = useCallback((p: BuildPhase) => {
    setBuilding(p.phase === 'building' ? p.stage : null)
    const slug = p.phase === 'matched' ? p.match.slug : p.phase === 'live' ? p.slug : null
    if (!slug) return
    const input = p.phase === 'matched' ? p.match.input : undefined
    setField((f) => ({ ...f, order: swapInto(f.order, slug, LIST), lit: slug, input, n: f.n + 1 }))
  }, [])

  return (
    <div className="home-ch home-ch-ask" ref={root}>
      <div className="home-ask">
        <div className="home-lockup">
          <Glyph />
          <span className="home-wordmark">{SITE.name}</span>
        </div>
        <h1 className="home-h">
          <Headline h={C[0].headline} />
        </h1>
        <BuilderInput variant="hero" onPhase={onPhase} start={DEMO} />
        <HoldBar />
        <div className="home-row">
          <Secondary to={C[0].secondary.href}>{C[0].secondary.label}</Secondary>
          {!phone && (
            <button type="button" className="home-next" onClick={onNext}>
              <Icon name="chevron-down" size={16} />
              <span className="num">02</span>
              {C[1].tab}
            </button>
          )}
        </div>
      </div>
      <aside className="home-shelf" aria-label={C[0].shelf}>
        <p className="home-shelf-label">
          <i className="bead" aria-hidden="true" />
          {C[0].shelf}
        </p>
        <div className="home-shelf-field" data-tidy-ignore={phone ? '' : undefined}>
          <PlateField key={layout.name} layout={layout} order={field.order} lit={field.lit} input={field.input} n={field.n}
            label={C[0].shelf} building={building} />
        </div>
      </aside>
    </div>
  )
}

// ---------- 02 Live tools ----------

export function ChTools({ phone }: ChapterProps) {
  const layout = phone ? CLUSTER_PHONE : CLUSTER
  return (
    <div className="home-ch home-ch-split home-ch-tools">
      <div className="home-obj home-cluster" data-tidy-ignore={phone ? '' : undefined}>
        <PlateField key={layout.name} layout={layout} order={layout.tools} lit="launch-check" n={0} label={C[1].tab}
          building={null} />
      </div>
      <div className="home-text">
        <h2 className="home-h">
          <Headline h={C[1].headline} n={TOOLS.length} br={!phone} />
        </h2>
        <p className="home-sub">{C[1].sub}</p>
        <div className="home-row">
          <Primary to={C[1].primary.href}>{C[1].primary.label}</Primary>
          <Secondary to={C[1].secondary.href}>{C[1].secondary.label}</Secondary>
        </div>
      </div>
    </div>
  )
}

// ---------- 03 Open source ----------

const FILE = 'graduation-watch'
const TYPED = 4 // the code rows the swarm types; the rest of the window is pasted in at once

// The tool's real file from `const tool` on: its name, question, the data it may call. blocks: the line ranges the
// cursor selects in turn (the calls, how it draws and how often, its question).
function useFile(lines: number) {
  const [src, setSrc] = useState('')
  const [sha, setSha] = useState('')
  useEffect(() => {
    let live = true
    toolSource(FILE).then(async (s) => {
      if (!live) return
      setSrc(s)
      const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
      if (live) setSha([...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join(''))
    }, () => {})
    return () => {
      live = false
    }
  }, [])
  return useMemo(() => {
    const text = src.split('\n')
    const from = Math.max(0, findLine(text, /^const tool\b/))
    const at = (re: RegExp) => (src ? findLine(text, re, from) : -1)
    const callsAt = at(/^\s*calls\s*:/)
    const readout = at(/^\s*readout\s*:/)
    const cadence = at(/^\s*cadenceMs\s*:/)
    const ask = at(/^\s*ask\s*:/)
    const blocks = ([
      [callsAt + 1, callsAt > 0 ? blockEnd(text, callsAt) - 1 : -1],
      [readout, cadence >= readout ? cadence : -1],
      [ask, ask],
    ] as [number, number][]).filter(([a, b]) => a > 0 && b >= a)
    return { painted: src ? paint(src) : [], total: src ? text.length - (src.endsWith('\n') ? 1 : 0) : 0, sha, from, to: from + lines, blocks }
  }, [src, sha, lines])
}

export function ChSource({ phone }: ChapterProps) {
  const file = useFile(phone ? 16 : 22) // more lines than the window holds: wrapped lines never leave it short
  const tool = useTool(FILE)
  const reading = tool.reading

  const shaShort = file.sha ? file.sha.slice(0, 12) + '…' + file.sha.slice(-6) : ''
  return (
    <div className="home-ch home-ch-split home-ch-source">
      <div className="home-obj home-file">
        <div className="home-file-head">
          <span className="mono home-file-path">{!phone && 'src/tools/seed/'}{FILE}.ts</span>
          <span className="pill">{C[2].licence}</span>
          <span className="meta num">{file.total > 0 && fill(C[2].lines, { n: file.total })}</span>
        </div>
        <div className="home-file-body" data-tidy-ignore>
          {file.painted.length > 0 && <Code lines={file.painted} from={file.from} to={file.to} more={file.from + TYPED} />}
        </div>
        <div className="home-file-foot">
          <span className="mono home-file-sha" title={file.sha}>
            <span className="meta">{C[2].sha}</span> {shaShort || '\u00a0'}
          </span>
          {/* the tool's own reading, once it has one (never a logo alone while the data is out) */}
          {reading && (
            <Link to={'/t/' + FILE} className="home-file-live">
              <Logo srcs={[reading.subject?.logo]} symbol={reading.subject?.symbol ?? ''} size={16} />
              <span className="num" data-live={binding(FILE)}><Tick value={reading.value} /></span>
              <span className="meta num">{fmtUtc(reading.at) + ' UTC'}</span>
            </Link>
          )}
        </div>
      </div>
      <div className="home-text">
        <h2 className="home-h">
          <Headline h={C[2].headline} br={!phone} />
        </h2>
        <p className="home-sub">{C[2].sub}</p>
        <div className="home-row">
          {SITE.repoUrl ? (
            <a href={SITE.repoUrl} className="btn btn-primary btn-lg home-btn" data-act="primary" target="_blank" rel="noreferrer">
              <span className="home-btn-glow" aria-hidden="true" />
              <Icon name="github" size={18} />
              {C[2].primary.label}
            </a>
          ) : (
            <Primary to={C[2].secondary.href}>{C[2].secondary.label}</Primary>
          )}
          {SITE.repoUrl ? (
            <Secondary to={C[2].secondary.href}>{C[2].secondary.label}</Secondary>
          ) : (
            <span className="pill pill-soon home-soon-pill" data-act="secondary">
              <Icon name="github" size={14} />
              {C[2].repoSoon}
            </span>
          )}
        </div>
      </div>
    </div>
  )
}

// ---------- 04 $ARGYRO ----------

// The token's lines on the soon board: the first two that are live today, and the two uses of $ARGYRO.
const PICKS = [0, 1, ...SOON.items.flatMap((it, i) => (it.text.includes(SITE.ticker) ? [i] : []))].slice(0, 4)

// Launch day: the contract to copy, who holds it (live, every 10 s) and where to see its chart.
function Holders({ address, phone }: { address: string; phone: boolean }) {
  const [h, setH] = useState<{ count: number; top10Pct: number }>()
  useEffect(() => {
    let live = true
    const load = () => {
      launchpad<{ count: number; top10Pct: number }>(`/api/tokens/${address}/holders?limit=20`, 10_000).then((x) => {
        if (live && Number.isFinite(x.count)) setH({ count: x.count, top10Pct: x.top10Pct })
      }, () => {})
    }
    load()
    const t = setInterval(load, 10_000)
    return () => {
      live = false
      clearInterval(t)
    }
  }, [address])
  return (
    <div className="home-token-live">
      <p className="meta">{TOKEN.stats.contract}</p>
      <div className="home-token-ca">
        <span className="mono">{phone ? shortAddr(address) : address}</span>
        <CopyButton text={address} label={TOKEN.copy} done={TOKEN.copied} />
      </div>
      <dl className="home-token-stats">
        <div>
          <dt className="meta">{TOKEN.stats.holders}</dt>
          <dd data-live={binding('top-holders')}>{h && <Tick value={fmtNum(h.count)} />}</dd>
        </div>
        <div>
          <dt className="meta">{TOKEN.stats.top10}</dt>
          <dd>{h && Number.isFinite(h.top10Pct) && <Tick value={fmtPct(h.top10Pct, 1)} />}</dd>
        </div>
      </dl>
      <p className="home-token-links">
        {[
          [TOKEN.chart, link.chart(address)],
          [TOKEN.explorer, link.rhToken(address)],
        ].map(([label, href]) => (
          <a key={href} href={href} target="_blank" rel="noreferrer">
            {label}
            <Icon name="arrow-up-right" size={14} />
          </a>
        ))}
      </p>
    </div>
  )
}

// The chain the token lives on, read live by chain-pulse: its pace and base fee (the block height already runs in
// the strip); the phone keeps the block rate only. The fee comes from the latest block.
const FEE = 'Robinhood Chain rpc · eth_getBlockByNumber'
function ChainLine({ compact }: { compact: boolean }) {
  const { reading } = useTool('chain-pulse')
  const fee = compact ? undefined : reading?.stats?.find((s) => /fee/i.test(s.label))
  return (
    <p className="home-chain">
      <Logo srcs={['/logos/sources/robinhood-chain.svg']} symbol={C[3].chain} size={16} />
      <span className="home-chain-name">{C[3].chain}</span>
      <span className="home-chain-v" data-live={binding('chain-pulse')}>{reading && <Tick value={reading.value} />}</span>
      {fee && (
        <span className="home-chain-fee">
          {fee.label} <span className="home-chain-v" data-live={FEE}><Tick value={fee.value} /></span>
        </span>
      )}
    </p>
  )
}

export function ChToken({ phone }: ChapterProps) {
  const address = SITE.tokenAddress
  return (
    <div className="home-ch home-ch-split home-ch-token">
      <div className="home-obj home-token">
        <div className="home-lockup">
          <Glyph />
          <span className="home-wordmark">{SITE.ticker}</span>
        </div>
        {address ? (
          <Holders address={address} phone={phone} />
        ) : (
          <ul className="home-soon">
            {PICKS.map((i) => {
              const it = SOON.items[i]
              return (
                <li key={i} data-status={it.status}>
                  <span className={'pill ' + (it.status === 'live' ? 'pill-live' : 'pill-soon')}>{it.status === 'live' ? SOON.live : SOON.soon}</span>
                  <span className="home-soon-text">{it.text}</span>
                </li>
              )
            })}
          </ul>
        )}
      </div>
      <div className="home-text">
        <h2 className="home-h">
          <Headline h={C[3].headline} br={!phone} />
        </h2>
        <p className="home-sub">{C[3].sub}</p>
        <ChainLine compact={phone} />
        <div className="home-row">
          <Primary to={C[3].primary.href}>{C[3].primary.label}</Primary>
          {SITE.xUrl ? (
            <Secondary href={SITE.xUrl}>{C[3].secondary.label}</Secondary>
          ) : (
            <Secondary to={C[3].faq.href}>{C[3].faq.label}</Secondary>
          )}
        </div>
      </div>
    </div>
  )
}
