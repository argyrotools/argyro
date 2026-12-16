import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { flushSync } from 'react-dom'
import { Link, useLocation } from 'react-router-dom'
import { SITE } from '../config.ts'
import { HOME, NAV } from '../content/copy.ts'
import { openingMode, reducedMotion } from '../hero/opening.ts'
import { PlateField } from '../hero/PlateField.tsx'
import { Tick } from '../sections/bits.tsx'
import { ETH } from '../tools/lib.ts'
import { useSourceHealth } from '../data/health.ts'
import { Logo } from '../ui/Logo.tsx'
import { dirOf, fill, fmtPct, fmtPrice } from '../ui/format.ts'
import { Icon } from '../ui/icons.tsx'
import { ChAsk, ChSource, ChTools, ChToken } from './chapters.tsx'
import { SHELF } from '../tools/registry.ts'
import { BACK_FAR, BACK_NEAR, backdrop, CLUSTER, LIST } from './fields.ts'
import { Strip } from './strip.tsx'
import { Swarm, type B1 } from '../swarm/engine.ts'
import { homePlan } from '../swarm/plans.ts'
import '../hero/hero.css'
import '../sections/sections.css'
import './home.css'

// The home: one screen, four chapters, no page scroll. A fixed frame (mark, ETH chip, the chapter index and its
// counter, the live strip, the footer line) stays put; only the stage changes. Wheel, trackpad, keys, swipe, the
// index, #hash and ?ch=1..4 move between chapters, and the last loops to the first. Behind it all, the field of
// glass plates, dimmed, drifts to a new spot on every chapter.
// The whole frame is drawn at 1440x900 (390x844 on phones) and zoomed to the screen, so it always fits.
// The agent swarm (src/swarm/) builds it in front of the visitor: the frame and the first chapter on load, each
// chapter's stage on every switch (a marquee clears the old one while the new one is built).

const IDS = HOME.chapters.map((c) => c.id)
const N = IDS.length
const BACK = [BACK_FAR, BACK_NEAR]
const ALL = SHELF.map((t) => t.slug)
// The plates a chapter's stage shows (01: the shelf as it stands; 03 and 04 show none).
const stageTools = (i: number, shelf: string[]) => (i === 0 ? shelf : i === 1 ? CLUSTER.tools : [])
const LOCK_MS = 450
const pad2 = (n: number) => String(n).padStart(2, '0')
// The ETH chip's numbers come from the socket's activeAssetCtx channel.
const ETH_API = 'ETH pools · /api/eth'

interface Mode {
  desk: boolean
  k: number // zoom
  w: number // the frame's own size in px, before the zoom
  h: number
}

function measure(): Mode {
  const W = innerWidth
  const H = innerHeight
  const desk = W >= 1200 && H >= 620
  const k = desk ? Math.min(W / 1440, H / 900) : Math.min(1.15, W / 390, H / 844)
  return { desk, k, w: W / k, h: H / k }
}

function useMode(): Mode {
  const [mode, setMode] = useState(measure)
  useEffect(() => {
    let raf = 0
    const sync = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        // A phone's keyboard shrinks the window while the box is in use: keep the frame as it was.
        if (document.activeElement instanceof HTMLInputElement && matchMedia('(pointer: coarse)').matches) return
        setMode((m) => {
          const n = measure()
          return n.desk === m.desk && Math.abs(n.w - m.w) < 0.5 && Math.abs(n.h - m.h) < 0.5 && n.k === m.k ? m : n
        })
      })
    }
    addEventListener('resize', sync)
    return () => {
      cancelAnimationFrame(raf)
      removeEventListener('resize', sync)
    }
  }, [])
  return mode
}

// ?ch=1..4 (as an index, or -1), then #ask #tools #source #token, else chapter 01.
function chQuery(): number {
  const q = Number(new URLSearchParams(location.search).get('ch'))
  return Number.isInteger(q) && q >= 1 && q <= N ? q - 1 : -1
}

// ?sw=1..4 with ?ch: QA of a switch. That chapter is built at once, then the swarm switches to ?ch.
function swQuery(): number {
  const q = Number(new URLSearchParams(location.search).get('sw'))
  return Number.isInteger(q) && q >= 1 && q <= N && chQuery() >= 0 && q - 1 !== chQuery() ? q - 1 : -1
}

function startChapter(): number {
  if (chQuery() >= 0) return chQuery()
  const i = IDS.indexOf(decodeURIComponent(location.hash.slice(1)) as (typeof IDS)[number])
  return i >= 0 ? i : 0
}

export default function Home() {
  const mode = useMode()
  const [start] = useState(startChapter)
  const [sw] = useState(swQuery)
  const [opening] = useState(() => openingMode().mode)
  const [ch, setCh] = useState(start)
  const [shelf, setShelf] = useState(LIST.tools)
  const [back, setBack] = useState(() => ({ rows: backdrop(BACK.map((l) => l.tools), stageTools(start, LIST.tools), ALL), n: 0 }))
  const layer = useRef<HTMLDivElement>(null)
  const panes = useRef<(HTMLElement | null)[]>([])
  const tabs = useRef<(HTMLButtonElement | null)[]>([])
  const swarm = useRef<Swarm | null>(null)
  const b1 = useRef<B1 | null>(null) // chapter 01's request, made by its opening, run by argyro
  const nav = useRef({ ch: start, dir: 1, lock: 0 })
  const { hash } = useLocation()

  // Move to chapter i (looping), from the wheel, keys, swipe or the index. The URL keeps the chapter's hash.
  const go = useCallback((i: number, dir?: number) => {
    const n = nav.current
    const to = ((i % N) + N) % N
    if (to === n.ch) return
    n.dir = dir ?? (to > n.ch ? 1 : -1)
    n.ch = to
    n.lock = performance.now() + LOCK_MS
    setCh(to)
    const url = new URL(location.href)
    url.searchParams.delete('ch')
    url.hash = IDS[to]
    history.replaceState(history.state, '', url)
  }, [])
  // Rendered at once (not on React's next turn), so the swarm's clear starts on the wheel's own frame.
  const step = useCallback((d: number, force = false) => {
    if (!force && performance.now() < nav.current.lock) return
    flushSync(() => go(nav.current.ch + d, d))
  }, [go])

  // A hash from the router (a link to /#source, back and forward). While ?ch is in the address (until the first
  // move drops it), it outranks the hash.
  useEffect(() => {
    if (chQuery() >= 0) return
    const i = IDS.indexOf(decodeURIComponent(hash.slice(1)) as (typeof IDS)[number])
    if (i >= 0) go(i)
  }, [hash, go])

  // The page itself never scrolls while the home is up.
  useEffect(() => {
    const html = document.documentElement
    html.classList.add('home-on')
    return () => {
      html.classList.remove('home-on')
    }
  }, [])

  // Wheel: one notch, or a trackpad push that adds up to 80 px, moves one chapter; moves are LOCK_MS apart. After
  // a move, wheel events the same way are that push's inertia tail and move nothing, until a new push shows: a
  // 120 ms pause, or two events in a row well above the low the tail had fallen to (a fresh swipe on top of it;
  // one noisy event is not enough). The other way
  // is always a new push. A push that lands inside the lock moves as the lock ends (one such move at most).
  // Keys: up, down, page up, page down, space (shift: back), home, end. Touch: a vertical swipe over 50 px, or a
  // quick flick; a swipe is never held back by the wheel's lock.
  useEffect(() => {
    let sum = 0
    let last = 0
    let dir = 0 // the last move's way while its tail runs, else 0
    let peak = 0 // the tail's speed, px per 16 ms: its highest since the move, and its lowest since that high
    let low = 0
    let rise = 0 // events in a row above the tail's low
    let timer = 0
    let busy = 0 // when the last move's own render ended: a pause counts from there, not from inside it
    const move = (d: number, v: number) => {
      clearTimeout(timer)
      timer = 0
      dir = d
      peak = low = v
      sum = 0
      step(d)
      busy = performance.now()
    }
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey) return
      const dy = e.deltaMode === 1 ? e.deltaY * 40 : e.deltaMode === 2 ? e.deltaY * innerHeight : e.deltaY
      if (Math.abs(e.deltaX) >= Math.abs(dy)) return // sideways, or empty
      const gap = e.timeStamp - last
      const pause = e.timeStamp - Math.max(last, busy)
      last = e.timeStamp
      const m = Math.abs(dy)
      // Speed, not size: a busy frame makes the browser merge a few events into one bigger one.
      const v = (m * 16) / Math.max(gap, 8)
      if (Math.sign(dy) === dir) {
        const up = low < peak && v > low * 1.6 + 4
        rise = up ? rise + 1 : 0
        if (pause > 120 || rise >= 2) dir = 0
        else {
          if (up) return
          if (v >= peak) peak = low = v
          else low = Math.min(low, v)
          return
        }
      }
      if (gap > 250 || Math.sign(dy) !== Math.sign(sum)) sum = 0
      // A mouse notch arrives as one large event (40-120 px, or lines); a trackpad builds up from small ones.
      const notch = e.deltaMode !== 0 || (sum === 0 && m >= 30)
      sum += dy
      if (!notch && Math.abs(sum) < 80) return
      const d = Math.sign(sum)
      const wait = nav.current.lock - performance.now()
      if (wait <= 0) move(d, v)
      // Unless by then the reader has turned back. (Browsers round a timer's delay down to whole ms: +1 so it never
      // fires just inside the lock, where step() would drop it.)
      else if (!timer) timer = window.setTimeout(() => (Math.sign(sum) === -d ? (timer = 0) : move(d, v)), Math.ceil(wait) + 1)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return
      const t = e.target instanceof Element ? e.target : null
      if (t?.closest('input, textarea, select, [contenteditable="true"]')) return
      const k = e.key
      if (k === ' ' && t?.closest('a, button, [role="tab"]')) return
      let d = 0
      if (k === 'ArrowDown' || k === 'PageDown' || (k === ' ' && !e.shiftKey)) d = 1
      else if (k === 'ArrowUp' || k === 'PageUp' || (k === ' ' && e.shiftKey)) d = -1
      else if (k === 'Home') d = -nav.current.ch
      else if (k === 'End') d = N - 1 - nav.current.ch
      else return
      e.preventDefault()
      if (d) step(d)
    }
    // The finger's speed over its last move (px/ms) tells a flick from a slow drag that stops short.
    let y0 = 0
    let x0 = 0
    let y1 = 0
    let t1 = 0
    let v = 0
    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return
      y0 = y1 = e.touches[0].clientY
      x0 = e.touches[0].clientX
      t1 = performance.now()
      v = 0
    }
    const onMove = (e: TouchEvent) => {
      const t = e.touches[0]
      if (!t || e.touches.length !== 1) return
      const now = performance.now()
      v = (y1 - t.clientY) / Math.max(1, now - t1)
      y1 = t.clientY
      t1 = now
    }
    const onEnd = (e: TouchEvent) => {
      const t = e.changedTouches[0]
      if (!t) return
      const dy = y0 - t.clientY
      const dx = x0 - t.clientX
      if (Math.abs(dy) <= Math.abs(dx) * 1.2) return
      const flick = Math.abs(dy) > 16 && Math.abs(v) > 0.45 && Math.sign(v) === Math.sign(dy)
      if (Math.abs(dy) > 50 || flick) step(Math.sign(dy), true)
    }
    addEventListener('wheel', onWheel, { passive: true })
    addEventListener('keydown', onKey)
    addEventListener('touchstart', onStart, { passive: true })
    addEventListener('touchmove', onMove, { passive: true })
    addEventListener('touchend', onEnd, { passive: true })
    return () => {
      clearTimeout(timer)
      removeEventListener('wheel', onWheel)
      removeEventListener('keydown', onKey)
      removeEventListener('touchstart', onStart)
      removeEventListener('touchmove', onMove)
      removeEventListener('touchend', onEnd)
    }
  }, [step])

  const phone = !mode.desk
  const live = useRef({ phone })
  live.current.phone = phone
  const plan = (i: number, first = false) => {
    const pane = panes.current[i]
    return layer.current && pane ? homePlan(i, layer.current, pane, { phone: live.current.phone, first, b1: b1.current }) : null
  }

  // The swarm, once per visit of the home: it builds the frame and the first chapter (with argyro's request on 01).
  // Reduced motion: no swarm, everything shows at once.
  useLayoutEffect(() => {
    if (reducedMotion()) {
      ;(window as unknown as { __swarm: unknown }).__swarm = { t: 0, phase: 'off', cursors: [], pieces: { total: 0, done: 0 }, builtAt: 0, peak: 0 }
      return
    }
    const open = openingMode()
    const freeze = open.mode === 'freeze' ? open.at : null
    const seed = Number(new URLSearchParams(location.search).get('seed')) || (freeze !== null ? 1 : 1 + Math.floor(Math.random() * 2 ** 30))
    const s = new Swarm({ phone: live.current.phone, freeze, seed, keepers: true })
    swarm.current = s
    const from = sw >= 0 ? plan(sw, true) : null
    const first = plan(nav.current.ch, !from)
    if (from && first) {
      s.build(from, true)
      s.switchTo(first)
    } else if (first) s.build(first)
    return () => {
      s.destroy()
      swarm.current = null
    }
    // Once per visit: chapters and layout changes reach the running swarm below.
  }, [])

  // A switch: the swarm clears the old stage with a marquee while it builds the new one.
  const shown = useRef(ch)
  useLayoutEffect(() => {
    if (shown.current === ch) return
    shown.current = ch
    const p = plan(ch)
    if (p) swarm.current?.switchTo(p)
  }, [ch])

  // A new layout (desk and phone, or a resize): the build finishes and the keepers find their places again.
  const laid = useRef('')
  const layoutKey = `${mode.desk ? 'd' : 'p'}${Math.round(mode.w)}x${Math.round(mode.h)}`
  useLayoutEffect(() => {
    const was = laid.current
    laid.current = layoutKey
    const p = was && plan(shown.current)
    if (p) swarm.current?.update(p, phone)
  }, [layoutKey, phone])

  // The index is a tablist: arrows move along it (and switch), Home and End jump.
  const onTabKey = (e: ReactKeyboardEvent) => {
    const k = e.key
    const d = k === 'ArrowDown' || k === 'ArrowRight' ? 1 : k === 'ArrowUp' || k === 'ArrowLeft' ? -1 : 0
    const to = k === 'Home' ? 0 : k === 'End' ? N - 1 : d ? (ch + d + N) % N : -1
    if (to < 0) return
    e.preventDefault()
    e.stopPropagation()
    go(to, d || undefined)
    tabs.current[to]?.focus()
  }

  const next = useCallback(() => go(nav.current.ch + 1, 1), [go])

  // A plate whose tool the stage now shows hands its slot to a tool shown nowhere (the backdrop's swap).
  useEffect(() => {
    setBack((b) => {
      const rows = backdrop(b.rows, stageTools(ch, shelf), ALL)
      return rows.every((r, i) => r.join() === b.rows[i].join()) ? b : { rows, n: b.n + 1 }
    })
  }, [ch, shelf])
  const props = (i: number) => ({ active: ch === i, phone, layoutKey })
  const stages = [
    <ChAsk key="ask" {...props(0)} play={start === 0 && sw < 0 && opening !== 'static'} b1={b1} onNext={next} onShelf={setShelf} />,
    <ChTools key="tools" {...props(1)} />,
    <ChSource key="source" {...props(2)} />,
    <ChToken key="token" {...props(3)} />,
  ]

  const index = (
    <div className="home-index" role="tablist" aria-label={HOME.chaptersLabel} aria-orientation={phone ? 'horizontal' : 'vertical'}
      onKeyDown={onTabKey}>
      {HOME.chapters.map((c, i) => (
        <button key={c.id} ref={(el) => {
          tabs.current[i] = el
        }} type="button" role="tab" id={'home-tab-' + c.id} aria-selected={ch === i} aria-controls={'home-' + c.id}
        tabIndex={ch === i ? 0 : -1} className="home-tab" onClick={() => go(i)}>
          <span className="home-tab-mark" aria-hidden="true" />
          {!phone && <span className="home-tab-n num">{pad2(i + 1)}</span>}
          <span className="home-tab-label">{c.tab}</span>
        </button>
      ))}
      {phone && <span className="home-tab-bar" aria-hidden="true" style={{ transform: `translateX(${ch * 100}%)` }} />}
    </div>
  )

  return (
    <div className={'home ' + (phone ? 'is-phone' : 'is-desk')}>
      <div className="home-layer" ref={layer} style={{ width: mode.w, height: mode.h, zoom: mode.k }}>
        {/* Desk only: on phones and tablets the words start right under the top bar, with no room for a row. */}
        {!phone && (
          <div className="home-back" aria-hidden="true" inert>
            {BACK.map((l, i) => (
              <div key={l.tools[0]} className={'home-back-row' + (i ? ' is-near' : ' is-far')} data-ch={ch}>
                <PlateField layout={l} order={back.rows[i]} lit="" n={back.n} label="" building={null} />
              </div>
            ))}
          </div>
        )}
        <header className="home-top">
          <Link to="/" className="home-brand" onClick={(e) => {
            e.preventDefault()
            go(0)
          }}>
            <img src="/brand/mark.svg" width={24} height={24} alt="" />
            <span>{NAV.home}</span>
          </Link>
          <div className="home-top-end">
            <EthChip />
            {SITE.xUrl && (
              <a className="btn btn-ghost home-icon" href={SITE.xUrl} target="_blank" rel="noreferrer">
                <Icon name="x" size={18} label={NAV.x} />
              </a>
            )}
            {SITE.repoUrl && (
              <a className="btn btn-ghost home-icon" href={SITE.repoUrl} target="_blank" rel="noreferrer">
                <Icon name="github" size={18} label={NAV.github} />
              </a>
            )}
          </div>
        </header>

        {!phone && (
          <nav className="home-side" aria-label={HOME.chaptersLabel}>
            {index}
            <p className="home-counter num" aria-live="polite">
              {fill(HOME.counter, { n: pad2(ch + 1), total: pad2(N) })}
            </p>
          </nav>
        )}

        <main className="home-stage">
          {HOME.chapters.map((c, i) => (
            <section key={c.id} id={'home-' + c.id} ref={(el) => {
              panes.current[i] = el
            }} role="tabpanel" aria-labelledby={'home-tab-' + c.id} className={'home-pane' + (ch === i ? ' is-on' : '')}
            inert={ch !== i} aria-hidden={ch !== i || undefined}>
              {stages[i]}
            </section>
          ))}
        </main>

        {phone && <nav className="home-tabs" aria-label={HOME.chaptersLabel}>{index}</nav>}
        <Strip />
        <footer className="home-foot">
          <span>{HOME.footer.line}</span>
          {HOME.footer.links.map((l) => (
            <Link key={l.href} to={l.href}>{l.label}</Link>
          ))}
        </footer>
      </div>
      <svg className="home-defs" width="0" height="0" aria-hidden="true" focusable="false">
        <defs>
          {/* The glass A sits on black: key the black out (alpha from its red and blue), keep the glass. */}
          <filter id="home-key" colorInterpolationFilters="sRGB">
            <feColorMatrix type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  1.6 0.4 1.6 0 -0.06" />
          </filter>
          <linearGradient id="home-glass" x1="0" y1="0" x2="0.9" y2="1">
            <stop offset="0" stopColor="#f25bfa" />
            <stop offset="0.5" stopColor="#c20fb4" />
            <stop offset="1" stopColor="#8a0a9e" />
          </linearGradient>
        </defs>
      </svg>
    </div>
  )
}

// ETH's price in Robinhood Chain's own pools and its 24 h change (price only on phones): the coin the chain runs on.
// Before the first price it shows the coin only. (The sec-eth classes are the chip's style, shared with the nav.)
function EthChip() {
  const eth = useSourceHealth().pools.eth
  return (
    <span className="sec-eth home-eth" role="group" aria-label={NAV.eth.aria}>
      <Logo srcs={[ETH.logo]} symbol={NAV.eth.symbol} size={16} />
      <span className="sec-eth-sym">{NAV.eth.symbol}</span>
      <span className="sec-eth-px" data-live={ETH_API}>{eth && <Tick value={fmtPrice(eth.price)} money={eth.price} />}</span>
      <span className="sec-eth-ch" data-live={ETH_API}>{eth && <span className={'num ' + dirOf(eth.change24hPct)}>{fmtPct(eth.change24hPct, 2, true)}</span>}</span>
    </span>
  )
}
