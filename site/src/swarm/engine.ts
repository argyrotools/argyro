// The swarm: argyro and the twelve shelf tools build the page in front of the visitor, then two or three of them stay
// and tend the live numbers. One canvas over the window draws every agent; the page under it is plain DOM.
//
// A plan (plans.ts) lists the pieces: elements and how each is built (typed, dragged out as a box or a picture, drawn
// with a pen, copied out of a sibling, a plate landed, a live number typed, a readout traced). A piece not built yet
// is hidden with data-sw="off" (visibility only: nothing moves when it shows); while it is built the engine sets its
// reveal (clip-path, opacity, translate) and when it is done every style it set is removed.
//
// Each agent's work is a generator stepped once a frame on the engine's own clock (real time, dt capped at 1/30 s: a
// late frame slows the agents for a moment, it never makes them jump). On the first load the clock starts once the
// fonts are in and the first paint is behind it. Rects and text are measured when a piece's work starts, never while
// drawing. When nothing moves the loop stops; timers wake it for the keepers' tending. Any error shows the whole page
// and stops the swarm.

import { agentOf, AGENTS, badge, binding, caret, marquee, MONO, PILL_H, pillSprite, ring, selection, shapeSprite, SHAPES, type Agent, type Shape, type Sprite } from './look.ts'
import './swarm.css'

export type Kind = 'type' | 'box' | 'image' | 'line' | 'dup' | 'plate' | 'read' | 'spark' | 'input' | 'b1' | 'paste'

// The first-load request (B1), run by src/hero/opening.ts. T in ms after argyro's click: the sentence typed, the send
// key pressed, the plate landed, the plate lit.
export interface B1 {
  input: HTMLInputElement
  send: HTMLElement
  T: { typed: number; press: number; land: number; lit: number }
  start(): void
  freeze(ms: number): void
  skip(): void // never started: the end state at once
  hurry(): void // started: the rest at 5x or faster
}

export interface Spec {
  el: HTMLElement | null | undefined
  kind: Kind
  frame?: boolean // part of the frame (built once, on the first load, after the stage's own pieces)
  rank?: number // lower first (default: the stage 0, the frame 1)
  who?: string // only this agent builds it
  after?: (HTMLElement | null | undefined)[] // pieces it waits for, besides any piece it sits in
  src?: HTMLElement | null // dup: the piece it is copied out of
  cps?: number // type: characters a second
  label?: string // the badge: a plate's data binding, a reading's source
  gate?: () => boolean // ready once true (its reading is in); waited for at most 3 s
  b1?: B1
  dark?: boolean // plate: lands as standby glass (the opening lights it)
  slug?: string // plate, read, spark: the tool, whose own agent goes first
  back?: boolean // box: dragged from its bottom-right corner to its top-left
  speed?: number // box: its drag's speed (0.85 by default)
  loose?: boolean // the pieces inside it need not wait for it (a long rule drawn while its contents are built)
  early?: boolean // taken once what it waits for has an agent: its own agent is there, ready, when that shows (the
  // default on a switch, but for the builder's input and a piece with an `after`)
}

export interface Plan {
  pieces: () => Spec[] // the stage, read from the DOM when its build starts
  frame?: Spec[] // the first load only: the frame, built with the stage
  keepers: string[] // the agents that stay, in the order they choose rest spots
  home: (name: string) => HTMLElement | null | undefined // each keeper rests beside this
  roots: HTMLElement[] // their live numbers ([data-live]) are tended
  root?: HTMLElement | null // the stage: hidden while its content is not in, kept visible while it is cleared
  plates?: () => HTMLElement[] // plates a pulse may refresh
  wait?: () => boolean // the stage's content is in (its build waits at most 1.5 s for it)
}

export interface Options {
  phone: boolean
  freeze: number | null // ?open=<ms>: step at 1/60 s to here and hold
  seed: number
  keepers: boolean
  explore?: boolean // a page that scrolls: scrolling finishes the build
}

type Pt = { x: number; y: number }
type Box = { x0: number; y0: number; x1: number; y1: number }
type Co = Generator<void, void, void>

// A line of text, as one agent types it (a line to an agent: two or three type one paragraph at once, each from the
// start of its own line).
interface Line {
  y0: number
  y1: number
  x0: number // the first character's left edge (screen px)
  edges: number[] // the right edge after each character
  text: string
}

interface Sel extends Box {
  hue: string
  fill: number
  label?: string | (() => string) // a badge (a function: read as it is drawn); '' = the live size, in the element's own px (k)
  k?: number
  handles: boolean
  a: number
  live?: Cur // the corner follows this cursor
  bb?: Box // where its badge was last drawn
  at?: Box // an act's badge: its place, chosen when the act starts (left-aligned there)
  fb?: Box // the box it ends as: the badge waits until the drag has most of its height
}

// A tend or a pulse: what its agents keep their pills and holds off (every word on screen, and the number a tend
// selects).
interface Act {
  K: Box[]
  S: Box | null
}

// A pill or a badge drawn earlier in the frame: a pill that stands still keeps off the still ones.
interface Taken {
  b: Box
  still: boolean
}

interface Piece {
  s: Spec
  el: HTMLElement
  kind: Kind
  rank: number
  deps: Piece[]
  est: number // how long its own work takes once its agents are on it, s, all told
  dur: number // its longest single task (a line of text, a drag)
  tail: number // that, and the longest chain of work waiting on it
  state: 0 | 1 | 2 | 3 // hidden, being built, shown (finishing), done
  taken: boolean // an agent is on it (or on one of its lines)
  early: boolean // see Spec.early
  gone: boolean // cleared: nothing but the clear touches it again
  r: DOMRect
  k: number // screen px per element px
  lines: Line[] | null
  typed: number[]
  open: number // line tasks still running
  props: Set<string>
  sel: Sel | null
  value?: string // input: the text it holds when built
  stage: boolean
  seq: number
}

interface Task {
  p: Piece
  i: number // the line, for type
  seq: number
  who?: string
  at: Pt
  taken: Cur | null
}

interface Cur {
  a: Agent
  x: number
  y: number
  vx: number // its velocity over the last step, px/s: a move that cuts in starts from it
  vy: number
  shape: Shape
  co: Co | null
  task: Task | null
  kind: string
  click: number
  work: boolean
  keeper: boolean
  rest: Pt | null
  sel: Sel | null
  caret: { x: number; y0: number; y1: number } | null
  flip: boolean
  seen: number // when its pill first met the window (it fades in)
  fast: boolean // coming in: its first move runs at 1.3
  inbound: boolean // coming in from outside: its pill rides on its side, unclamped, until it is whole in the window
  side: 1 | -1 // the pill's side while it comes in or leaves
  pin: string | null // an act's pill place, held through its drag and its hold
  anchor: { p: Pt; at: Pt } | null // a tend's pill, standing at p beside the number while the agent selects it
  // (from when its tip is within 60 px of at, the corner it starts the box from)
  mt: number // when it last moved faster than 40 px/s (a pill that stands still keeps off the still ones)
  act: Act | null
  po: Pt | null // the pill's offset from the tip, as drawn
  pk: string // which place that is: a new place is eased to over 180 ms
  pf: Pt | null // the offset that easing started from
  pt0: number
  pt: number // when the pill was last drawn
  pq: { x: number; y: number; w: number; h: number } | null // the pill as drawn in the last frame (none: not drawn)
}

interface Look {
  shapes: Record<Shape, Sprite>
  pill: Sprite & { dotX: number }
}

// Position along a move: velocity ∝ u²(1−u)⁴, the peak at a third, C2-smooth at both ends (no jump in speed or
// acceleration as a move starts or stops).
const ease = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * u * (35 + u * (-105 + u * (126 + u * (-70 + u * 15)))))
const smooth = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * u * (10 + u * (6 * u - 15)))
// A move's length in s: 0.1 + 0.011·√d, at least 0.13 and at most 0.6, over the speed.
export const moveSecs = (d: number, speed = 1) => Math.min(0.6, Math.max(0.13, 0.1 + 0.011 * Math.sqrt(d))) / speed
const PASTE = 0.22 // a pasted block wipes in from its top, s
const pasteAt = (r: DOMRect): Pt => ({ x: r.left + 6, y: r.top + 9 }) // where it is pasted: its first line's start
const meets = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1
const boxOf = (r: DOMRect, pad = 0): Box => ({ x0: r.left - pad, y0: r.top - pad, x1: r.right + pad, y1: r.bottom + pad })
// A piece's box, made once per measure (no new object a frame).
const boxes = new WeakMap<DOMRect, Box>()
const boxR = (r: DOMRect) => {
  let b = boxes.get(r)
  if (!b) boxes.set(r, (b = boxOf(r)))
  return b
}
const within = (b: Box, W: number, H: number, m = 4) => b.x0 >= m && b.y0 >= m && b.x1 <= W - m && b.y1 <= H - m
// Pieces that are words on the page: a pill that stands still keeps off them.
const WORDS = new Set<Kind>(['type', 'read', 'input', 'b1', 'paste'])
const PUNCT = /[\s.,;:!?)]/

function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Screen px per element px: the home's zoom, a plate's tilt. offsetWidth is whole px, so the ratio is read from a
// box at least 160 px wide that shares the element's transforms (up to the nearest transformed ancestor).
function scaleOf(el: HTMLElement, r: DOMRect) {
  let e: HTMLElement | null = el
  for (let i = 0; e && i < 6; i++, e = e.parentElement) {
    const w = e.offsetWidth
    if (w >= 160 || (w > 0 && (e.parentElement?.offsetWidth ?? 0) <= 0)) return (e === el ? r.width : e.getBoundingClientRect().width) / w
    if (w > 0 && getComputedStyle(e).transform !== 'none') break
  }
  return el.offsetWidth > 0 ? r.width / el.offsetWidth : 1
}

// An element's text, line by line, with each character's right edge (one Range per character).
function measureText(el: HTMLElement): Line[] {
  const lines: Line[] = []
  const range = document.createRange()
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const s = n.nodeValue ?? ''
    for (let i = 0; i < s.length; i++) {
      const wide = s.charCodeAt(i) >= 0xd800 && s.charCodeAt(i) < 0xdc00 ? 2 : 1
      range.setStart(n, i)
      range.setEnd(n, i + wide)
      const b = range.getBoundingClientRect()
      const ch = s.slice(i, i + wide)
      i += wide - 1
      let line = lines.at(-1)
      // collapsed white space, and a space that wrapped, stay at the end of the line before
      if ((!b.height && !b.width) || (line && /\s/.test(ch) && b.top >= (line.y0 + line.y1) / 2)) {
        if (line) {
          line.edges.push(line.edges.at(-1) ?? line.x0)
          line.text += ch
        }
        continue
      }
      if (!line || b.top >= (line.y0 + line.y1) / 2) lines.push((line = { y0: b.top, y1: b.bottom, x0: b.left, edges: [], text: '' }))
      line.y0 = Math.min(line.y0, b.top)
      line.y1 = Math.max(line.y1, b.bottom)
      line.edges.push(Math.max(line.edges.at(-1) ?? b.left, b.right))
      line.text += ch
    }
  }
  return lines.filter((l) => l.edges.length)
}

// A readout's line as it was drawn (its canvas's data-trace: points as fractions of the box), or null.
function traceOf(c: HTMLCanvasElement | null): Pt[] | null {
  const out = (c?.dataset.trace ?? '').split(' ').map((q) => {
    const [x, y] = q.split(',').map(Number)
    return { x, y }
  }).filter((q) => Number.isFinite(q.x) && Number.isFinite(q.y))
  return out.length > 1 ? out : null
}

export class Swarm {
  private readonly cv: HTMLCanvasElement
  private readonly g: CanvasRenderingContext2D
  private readonly o: Options
  private readonly rnd: () => number
  private readonly mo: MutationObserver
  private dpr = 1
  private W = 0
  private H = 0
  private z: number // the cursors' own scale
  private t = 0
  private last = 0
  private typ = 1 / 60 // the frame interval the page usually gets (60 Hz, 120 Hz, a phone saving power at 30)
  private raf = 0
  private looping = false
  private dead = false
  private frozen = false
  private waiting: { plan: Plan; until: number } | null = null // the stage's content is not in yet
  private looks = new Map<string, Look>()
  private logos = new Map<string, HTMLImageElement>()
  private cursors: Cur[] = []
  private pieces: Piece[] = []
  private byEl = new Map<Element, Piece>()
  private tasks: Task[] = []
  private fx: Co[] = []
  private rings: { x: number; y: number; t: number; hue: string }[] = []
  private queue: string[] = []
  private target = 0
  private nextSpawn = 0
  private plan: Plan | null = null
  private t0 = 0
  private building = false
  private spare = false // agents to spare (a switch, a page head): work is waited for in place
  private builtAt: number | null = null
  private peak = 0
  private phase: 'build' | 'clear' | 'rest' | 'off' = 'rest'
  private clearing: { pieces: Piece[]; sel: Sel | null; root: HTMLElement | null; t0: number } | null = null
  private b1: { at: number; b1: B1 } | null = null
  private ptr = { t: -1e9 }
  private changed = new WeakMap<Element, number>() // performance.now() when each live number last changed
  private timers = { tend: 0, pulse: 0 }
  private tended: { el: Element | null; who: string } = { el: null, who: '' } // the last tend: the next picks another
  private tendAt = new WeakMap<Element, number>() // when each live number was last tended
  private turns = new Map<string, number>() // when each keeper last tended
  private pulsed: Element | null = null // the plate pulsed last: the next picks another
  private pulsing = false
  private taken: Taken[] = [] // this frame's pills and badges, as drawn
  private lag = 0 // the first load: frames still held at dt 0 (the first paint lands, the fonts come in)
  private fontsIn = false
  private idling = false // a prebuild is waiting for an idle moment
  private work = 0
  private stepping = false
  private writes: (() => void)[] = [] // the frame's DOM writes, made after all its reads

  constructor(o: Options) {
    this.o = o
    this.rnd = rng(o.seed)
    this.z = o.phone ? 0.9 : 1
    this.cv = document.createElement('canvas')
    this.cv.className = 'sw-canvas'
    this.cv.setAttribute('aria-hidden', 'true')
    document.body.append(this.cv)
    this.g = this.cv.getContext('2d')!
    this.size()
    // When each live number last changed, for the keepers' badges ("ETH pools · 0.4 s"): wall time, since the engine's
    // clock stands still while the swarm rests.
    this.mo = new MutationObserver((list) => {
      for (const m of list) {
        const el = (m.target instanceof Element ? m.target : m.target.parentElement)?.closest('[data-live]')
        if (el) this.changed.set(el, performance.now())
      }
    })
    for (const ev of ['pointerdown', 'touchstart', 'keydown'] as const) addEventListener(ev, this.onInput, { capture: true, passive: true })
    // focus moving into a piece not built yet (a script, a screen reader) shows everything too
    addEventListener('focusin', this.onFocus, { capture: true })
    // a page that scrolls: the visitor's wheel, or the page itself scrolling (not a panel scrolled by the page's code)
    if (o.explore) {
      addEventListener('wheel', this.onInput, { capture: true, passive: true })
      addEventListener('scroll', this.onInput, { passive: true })
    }
    addEventListener('pointermove', this.onPointer, { passive: true })
    addEventListener('resize', this.onResize)
    document.addEventListener('visibilitychange', this.onVisible)
    // The pills' font: draw them again once it is in. Every agent's logo is decoded up front, so no frame waits on one.
    const font = document.fonts?.load('11px "Commit Mono"').then(() => {
      this.looks.clear()
      this.redraw()
      if (!this.building) this.prebuild()
    }, () => {})
    void Promise.race([Promise.all([font, document.fonts?.ready]), new Promise((r) => setTimeout(r, 400))]).then(() => {
      this.fontsIn = true
    })
    for (const a of AGENTS) this.logo(a)
    // The QA hook: read on demand, so a visit nobody measures pays nothing for it a frame.
    const sw = this
    ;(window as unknown as { __swarm: unknown }).__swarm = {
      get t() {
        return Math.round(sw.t * 10000) / 10000
      },
      get phase() {
        return sw.dead ? 'off' : sw.phase
      },
      get cursors() {
        return sw.dead ? [] : sw.cursors.filter((c) => c.x > -300 && c.x < sw.W + 300).map((c) => ({
          name: c.a.name, x: Math.round(c.x * 10) / 10, y: Math.round(c.y * 10) / 10, shape: c.shape, kind: c.kind,
          pill: c.pq ?? undefined, // as drawn in the last frame (none while it is off the window)
        }))
      },
      get pieces() {
        return { total: sw.pieces.length, done: sw.pieces.filter((p) => p.state === 3).length }
      },
      get builtAt() {
        return sw.builtAt
      },
      get peak() {
        return sw.peak
      },
      get workMs() {
        return Math.round(sw.work * 100) / 100
      },
    }
    if (import.meta.env.DEV) (window as unknown as { __sw: unknown }).__sw = this
  }

  // ---------- the public side ----------

  // Build a plan: the first load (frame and stage), or at once (?sw: the chapter a switch leaves).
  build(plan: Plan, instant = false) {
    if (this.dead) return
    this.plan = plan
    this.observe(plan)
    this.spare = !plan.frame
    this.load(plan.frame ?? [])
    this.target = this.o.explore || this.o.phone ? 8 : 13
    // the clock starts on the second frame after the first paint, with the fonts in: no agent lurches on a long frame
    this.lag = 2
    if (!instant) return this.begin(plan)
    this.load(plan.pieces())
    this.finishNow(false)
    for (const name of this.o.keepers ? plan.keepers : []) {
      const c = this.add(name, { x: -1e4, y: 0 })
      c.keeper = true
      const s = this.spot(c)
      if (!s) continue
      c.x = s.x
      c.y = s.y
      c.rest = s
      c.kind = 'rest'
    }
    this.cursors = this.cursors.filter((c) => c.rest)
    this.redraw()
  }

  // A chapter switch: the old stage is cleared by a marquee while the new one is built.
  switchTo(plan: Plan) {
    if (this.dead) return
    const prev = this.plan
    const root = prev?.root ?? null
    this.plan = plan
    this.observe(plan)
    if (this.clearing) this.endClear()
    this.unwait()
    for (const c of this.cursors) if (c.task?.p.stage || c.kind === 'tend' || c.kind === 'pulse') this.drop(c)
    this.pulsing = false
    const old = this.pieces.filter((p) => p.stage)
    // B1 goes with the old stage: not clicked yet, it ends at once (started, the opening hurries itself on the input)
    if (!this.b1) for (const p of old) if (p.kind === 'b1') p.s.b1?.skip()
    // what the old stage shows now that the swarm did not build (re-rendered since) goes with it
    for (const s of prev?.pieces() ?? []) if (s.el?.isConnected && !this.byEl.has(s.el)) old.push(this.piece(s, 0, 3))
    this.pieces = this.pieces.filter((p) => !p.stage)
    this.tasks = this.tasks.filter((k) => !k.p.stage)
    for (const p of old) {
      p.gone = true
      this.byEl.delete(p.el)
    }
    for (const c of this.cursors) {
      c.keeper = this.o.keepers && plan.keepers.includes(c.a.name)
      if (!c.co && c.x > -9e3) {
        c.rest = null
        c.co = this.life(c)
      }
    }
    if (old.some((p) => p.state > 0)) this.startClear(old, root)
    else for (const p of old) this.hide(p)
    this.begin(plan)
  }

  // Everything shows now; the agents that are not keepers leave.
  finish() {
    if (this.building || this.clearing || this.waiting) this.finishNow(true)
  }

  // The window changed between desk and phone: new cursor size, new homes for the keepers.
  update(plan: Plan, phone: boolean) {
    this.plan = plan
    this.observe(plan)
    if (phone !== this.o.phone) {
      this.o.phone = phone
      this.z = phone ? 0.9 : 1
      this.looks.clear()
    }
    this.onResize()
  }

  destroy() {
    this.dead = true
    cancelAnimationFrame(this.raf)
    clearTimeout(this.timers.tend)
    clearTimeout(this.timers.pulse)
    this.mo.disconnect()
    this.unwait()
    if (!this.b1) this.pieces.find((p) => p.kind === 'b1')?.s.b1?.skip()
    for (const p of this.pieces) this.settle(p)
    if (this.clearing) for (const p of this.clearing.pieces) this.settle(p)
    this.clearing?.root?.removeAttribute('data-leaving')
    // stages cleared by earlier switches stay hidden only while the swarm is there to build them again
    for (const el of document.querySelectorAll<HTMLElement>('[data-sw]')) delete el.dataset.sw
    for (const ev of ['pointerdown', 'touchstart', 'keydown', 'wheel'] as const) removeEventListener(ev, this.onInput, { capture: true })
    removeEventListener('focusin', this.onFocus, { capture: true })
    removeEventListener('scroll', this.onInput)
    removeEventListener('pointermove', this.onPointer)
    removeEventListener('resize', this.onResize)
    document.removeEventListener('visibilitychange', this.onVisible)
    this.cv.remove()
  }

  // ---------- loading a plan ----------

  private observe(plan: Plan) {
    this.mo.disconnect()
    for (const r of plan.roots) this.mo.observe(r, { subtree: true, characterData: true, childList: true })
  }

  private piece(s: Spec, seq: number, state: Piece['state'] = 0): Piece {
    const el = s.el!
    return {
      s, el, kind: s.kind, rank: s.rank ?? (s.frame ? 1 : 0), deps: [], est: 0, dur: 0, tail: 0, state, taken: false, early: false, gone: false, r: el.getBoundingClientRect(), k: 1,
      lines: null, typed: [], open: 0, props: new Set(), sel: null, stage: !s.frame, seq,
    }
  }

  private load(specs: Spec[]) {
    const fresh: Piece[] = []
    specs.forEach((s, seq) => {
      const el = s.el
      if (!el || this.byEl.has(el)) return
      const p = this.piece(s, seq)
      fresh.push(p)
      this.byEl.set(el, p)
    })
    // A piece waits for the piece it sits in, for its `after` and, when it is a copy, for its source.
    for (const p of fresh) {
      const deps = new Set<Piece>()
      for (let e = p.el.parentElement; e; e = e.parentElement) {
        const d = this.byEl.get(e)
        if (d) {
          if (!d.s.loose) deps.add(d)
          break
        }
      }
      p.early = p.s.early ?? (this.spare && !p.s.after?.length && p.kind !== 'input' && p.kind !== 'b1')
      for (const a of p.s.after ?? []) {
        const d = a && this.byEl.get(a)
        if (d) deps.add(d)
      }
      const src = p.s.src
      const from = src && this.byEl.get(src)
      if (from) deps.add(from)
      deps.delete(p)
      p.deps = [...deps]
      if (p.kind === 'input') {
        const input = p.el as HTMLInputElement
        p.value = input.value
        input.value = ''
      } else if (p.kind !== 'b1') this.hide(p)
      this.pieces.push(p)
      // its own work: the click, then the typing, the drag and its reveal, the pen or the copy
      const r0 = p.r
      const q0 = src?.getBoundingClientRect()
      p.est = 0.06 + (p.kind === 'type' || p.kind === 'read' ? (p.el.textContent?.length ?? 0) / (p.s.cps ?? 67)
        : p.kind === 'line' ? Math.min(0.9, r0.width / 900) + 0.04
        : p.kind === 'spark' ? Math.min(0.35, (1.5 * r0.width) / 1200) + 0.04
        : p.kind === 'dup' ? (q0 ? moveSecs(Math.hypot(r0.left - q0.left, r0.top - q0.top), 0.85) : 0)
        : p.kind === 'b1' ? (p.s.b1?.T.typed ?? 0) / 1000
        : p.kind === 'input' ? (p.value?.length ?? 0) / (p.s.cps ?? 67)
        : p.kind === 'paste' ? PASTE
        : moveSecs(Math.hypot(r0.width, r0.height), p.s.speed ?? 0.85) + (p.kind === 'image' ? 0.26 : p.kind === 'plate' ? 0.36 : 0.16))
      // the longest single task in it: typing goes a line to an agent
      p.dur = p.est
      if (p.kind === 'type') {
        const cs = getComputedStyle(p.el)
        const lh = parseFloat(cs.lineHeight) || (parseFloat(cs.fontSize) || 16) * 1.2
        p.dur = 0.06 + (p.est - 0.06) / Math.max(1, Math.round(r0.height / (lh * p.r.width / (p.el.offsetWidth || p.r.width))))
      }
      // where its agent goes first: a box's first corner, a copy's source, a pasted block's top, else the start of its
      // first line
      const q = (p.kind === 'dup' && q0) || r0
      const at = p.kind === 'box' || p.kind === 'image' || p.kind === 'plate'
        ? (p.s.back ? { x: r0.right, y: r0.bottom } : { x: r0.left, y: r0.top })
        : p.kind === 'paste' ? pasteAt(r0)
        : { x: q.left, y: q.top + q.height / 2 }
      this.tasks.push({ p, i: 0, seq: p.seq, who: p.s.who, at, taken: null })
    }
    // The longest chain of work waiting on each piece (a flight and a click between two links): long chains go first.
    const next = new Map<Piece, Piece[]>()
    for (const p of fresh) for (const d of p.deps) next.set(d, [...(next.get(d) ?? []), p])
    const tail = (p: Piece): number => p.tail || (p.tail = p.dur + Math.max(0, ...(next.get(p) ?? []).map((q) => 0.25 + tail(q))))
    for (const p of fresh) tail(p)
  }

  // Who comes in, in order: the agents with work only they can do, then the keepers, then the rest at random.
  private order(plan: Plan, here: string[]) {
    const out: string[] = []
    const push = (n?: string) => {
      if (n && !out.includes(n) && !here.includes(n)) out.push(n)
    }
    // argyro first, then the agents with work only they can do, then the keepers
    if (this.tasks.some((k) => k.who === AGENTS[0].name)) push(AGENTS[0].name)
    for (const k of this.tasks) push(k.who)
    for (const n of this.o.keepers ? plan.keepers : []) push(n)
    const rest = AGENTS.map((a) => a.name).filter((n) => !out.includes(n) && !here.includes(n))
    for (let i = rest.length - 1; i > 0; i--) {
      const j = Math.floor(this.rnd() * (i + 1))
      ;[rest[i], rest[j]] = [rest[j], rest[i]]
    }
    return [...out, ...rest]
  }

  private begin(plan: Plan) {
    this.building = true
    this.spare = !plan.frame
    this.builtAt = null
    this.t0 = this.t
    this.peak = this.cursors.filter((c) => this.inside(c)).length
    this.nextSpawn = this.t
    if (!this.clearing) this.phase = 'build'
    if (plan.wait && !plan.wait()) {
      // The stage's content is not in yet: it stays blank (the frame and a clear go on meanwhile), at most 1.5 s.
      this.waiting = { plan, until: performance.now() + 1500 }
      if (plan.root) plan.root.dataset.sw = 'off'
    } else this.loadStage(plan)
    if (this.o.freeze !== null && !this.frozen) void this.runFrozen(this.o.freeze)
    else this.kick()
  }

  private loadStage(plan: Plan) {
    this.unwait()
    const n = this.pieces.length
    this.load(plan.pieces())
    const here = this.cursors.filter((c) => c.x > -9e3)
    // a switch: as many agents as the new stage's work needs (about 0.9 s of it each), 8-13 (5-6 on a phone); a page
    // head 6-8
    if (!plan.frame) {
      const work = this.pieces.slice(n).reduce((a, p) => a + p.est + 0.3, 0)
      const [lo, hi] = this.o.phone ? [5, 6] : this.o.explore ? [6, 8] : [8, 13]
      this.target = Math.max(here.length, Math.min(hi, Math.max(lo, Math.ceil(work / 0.9))))
    }
    this.queue = this.order(plan, here.map((c) => c.a.name))
  }

  private unwait() {
    const w = this.waiting
    this.waiting = null
    if (w?.plan.root) delete w.plan.root.dataset.sw
  }

  // ---------- the loop ----------

  private kick() {
    if (this.dead || this.frozen || this.looping || document.visibilityState === 'hidden') return
    this.looping = true
    this.last = performance.now()
    this.raf = requestAnimationFrame(this.frame)
  }

  // A late frame moves the agents no further than 1.25 usual frames (and never more than 1/30 s): a stall shows as a
  // pause, never as a jump.
  private frame = (now: number) => {
    if (this.dead) return
    const raw = Math.max(0, (now - this.last) / 1000)
    if (raw < 2.5 * this.typ) this.typ += 0.1 * (raw - this.typ)
    let dt = Math.min(1 / 30, 1.25 * this.typ, raw)
    this.last = now
    if (this.lag > 0) {
      dt = 0
      if (this.fontsIn) this.lag--
    }
    const w0 = performance.now()
    let more = false
    try {
      more = this.step(dt)
      this.draw()
    } catch (e) {
      this.bail(e)
      return
    }
    this.work = performance.now() - w0
    if (more) this.raf = requestAnimationFrame(this.frame)
    else this.looping = false
  }

  // One step: spawn, run every agent and effect, write the text reveals. True while anything moves.
  private step(dt: number): boolean {
    this.stepping = true
    try {
      return this.stepIn(dt)
    } finally {
      this.stepping = false
      const ws = this.writes
      this.writes = []
      for (const f of ws) f()
    }
  }

  private stepIn(dt: number): boolean {
    this.t += dt
    const w = this.waiting
    if (w && (performance.now() > w.until || w.plan.wait!())) this.loadStage(w.plan)
    this.spawn()
    for (const c of this.cursors) {
      const x = c.x
      const y = c.y
      if (c.co?.next().done) c.co = null
      // its velocity, for a move that cuts in (none across a jump: an agent placed, or one coming in)
      const d = Math.hypot(c.x - x, c.y - y)
      if (dt > 0) {
        c.vx = d > 300 ? 0 : (c.x - x) / dt
        c.vy = d > 300 ? 0 : (c.y - y) / dt
        if (d > 40 * dt) c.mt = this.t
      }
      // the pill fades in from when it first meets the window (it rides in beside its tip); coming in, it rides on its
      // side until it is whole in the window
      const by = this.inside(c) ? null : this.pillBy(c)
      if (by && !(by.x0 < this.W && by.x1 > 0 && by.y0 < this.H && by.y1 > 0)) c.seen = -1
      else if (c.seen < 0) c.seen = this.t
      if (c.inbound && within(by ?? this.pillBy(c), this.W, this.H)) c.inbound = false
    }
    this.cursors = this.cursors.filter((c) => c.co || c.x > -9e3)
    this.fx = this.fx.filter((f) => !f.next().done)
    if (this.clearing && this.t - this.clearing.t0 > 0.8) this.endClear() // whatever the marquee missed
    for (const p of this.pieces) if (p.state === 1 && p.lines && p.kind === 'type') this.clipText(p)
    this.peak = Math.max(this.peak, this.cursors.filter((c) => this.inside(c)).length)
    if (this.building && !this.waiting && this.pieces.every((p) => p.state === 3)) this.built()
    if (this.building) this.wake()
    return this.cursors.some((c) => c.co) || this.fx.length > 0 || this.rings.length > 0 || !!this.clearing || this.building
  }

  // Agents at rest go back to work when a task waits for them.
  private wake() {
    for (const c of this.cursors) {
      if (c.co || c.x < -9e3 || !this.pick(c)) continue
      c.rest = null
      c.co = this.life(c)
    }
  }

  private built() {
    this.building = false
    this.queue = []
    this.builtAt = Math.round(this.t * 1000) / 1000
    if (!this.clearing) this.phase = 'rest'
    this.schedule()
    this.prebuild()
  }

  // One agent every 30-45 ms (25-40 on a switch) while the swarm is under its target and a task is ready for the next
  // one in line. Work only one agent can do (its own plate) brings that agent in even when the swarm is full (a switch
  // in mid-build).
  private spawn() {
    if (!this.building || this.t < this.nextSpawn || !this.plan) return
    const here = this.cursors.filter((c) => c.x > -9e3)
    let k = this.tasks.find((k) => k.who && !k.taken && k.p.state < 3 && !here.some((c) => c.a.name === k.who) && this.ready(k)) ?? null
    let name = k?.who ?? ''
    if (!k && here.length >= this.target) return
    if (!this.queue.length) this.queue = this.order(this.plan, here.map((c) => c.a.name))
    for (let i = 0; i < this.queue.length && !k; i++) {
      name = this.queue[i]
      if (here.some((c) => c.a.name === name)) {
        this.queue.splice(i--, 1)
        continue
      }
      k = this.pick({ a: agentOf(name), x: 0, y: 0 } as Cur, true)
      if (k) this.queue.splice(i, 1)
    }
    if (!k) return
    this.queue = this.queue.filter((n) => n !== name)
    // In from the window edge nearest its first task, 30 px outside.
    const { x, y } = k.at
    const d = [x, this.W - x, y, this.H - y]
    const m = d.indexOf(Math.min(...d))
    const c = this.come(name, m === 0 ? { x: -30, y } : m === 1 ? { x: this.W + 30, y } : m === 2 ? { x, y: -30 } : { x, y: this.H + 30 }, x)
    c.keeper = this.o.keepers && !!this.plan?.keepers.includes(name)
    k.taken = c
    k.p.taken = true
    c.fast = true
    c.co = this.life(c, k)
    this.nextSpawn = Math.max(this.nextSpawn, this.t - 0.02) + (this.spare ? 0.025 + 0.015 * this.rnd() : 0.03 + 0.015 * this.rnd())
  }

  private add(name: string, at: Pt): Cur {
    const c: Cur = {
      a: agentOf(name), x: at.x, y: at.y, vx: 0, vy: 0, shape: 'arrow', co: null, task: null, kind: 'enter', click: -1, work: false,
      keeper: false, rest: null, sel: null, caret: null, flip: false, seen: -1, fast: false, inbound: false, side: 1, pin: null, anchor: null, mt: 0,
      act: null, po: null, pk: '', pf: null, pt0: 0, pt: -1, pq: null,
    }
    this.cursors = this.cursors.filter((x) => x.a.name !== name)
    this.cursors.push(c)
    return c
  }

  // An agent coming in from outside the window, toward x: its pill rides in on the side it will keep there (left of
  // the tip near the right edge).
  private come(name: string, at: Pt, x: number): Cur {
    const c = this.add(name, at)
    c.inbound = true
    c.side = at.x > this.W || x + (11 * this.z + this.look(c.a).pill.w) > this.W - 4 ? -1 : 1
    return c
  }

  // ---------- choosing work ----------

  // Its pieces are shown (or, for early work, have an agent on them; early work only it can do needs neither: it
  // waits at its place while the others build them) and its reading is in.
  private ready(k: Task) {
    if (k.p.deps.some((d) => d.state < 2 && !(k.p.early && (d.taken || k.who)))) return false
    return !k.p.s.gate || k.p.s.gate() || this.t - this.t0 > 3
  }

  // Early work: the agent is in place; it starts once what it waits for shows.
  private *held(p: Piece): Co {
    while (!p.gone && p.deps.some((d) => d.state < 2)) yield
  }

  // The open task with the lowest rank × 150 (the stage 0, the frame 1) + distance, less 500 a second of the work it
  // starts (its own and the longest chain waiting on it: long chains start early); work only it can do, or its own
  // plate's, comes first; work it would wait at costs 150 more.
  private pick(c: Cur, entering = false): Task | null {
    let best: Task | null = null
    let cost = Infinity
    for (const k of this.tasks) {
      if (k.taken || k.p.state === 3 || (k.who && k.who !== c.a.name) || !this.ready(k)) continue
      const v = k.p.rank * 150 + (entering ? 0 : Math.hypot(k.at.x - c.x, k.at.y - c.y)) + k.seq * 6 - k.p.tail * 500 -
        (k.p.s.slug === c.a.name ? 260 : 0) - (k.who ? 400 : 0) + (k.p.deps.some((d) => d.state < 2) ? 150 : 0)
      if (v < cost) {
        cost = v
        best = k
      }
    }
    return best
  }

  private open(c: Cur) {
    return this.tasks.find((k) => !k.taken && k.p.state < 2 && (!k.who || k.who === c.a.name))
  }

  // An agent's life: work while there is work, wait a little for work about to open, then rest (a keeper) or leave.
  private *life(c: Cur, first?: Task): Co {
    let k: Task | null = first ?? null
    let since = -1
    for (;;) {
      k ??= this.pick(c)
      if (k) {
        k.taken = c
        k.p.taken = true
        c.task = k
        c.work = true
        c.kind = k.p.kind
        c.flip = false
        since = -1
        yield* this.run(c, k)
        c.task = null
        c.work = false
        c.shape = 'arrow'
        k = null
        continue
      }
      // wait (at most 0.6 s) while more work is about to open than agents already waiting for it
      if (since < 0) since = this.t
      const waiting = this.cursors.filter((x) => x !== c && x.kind === 'idle').length
      const open = this.tasks.filter((x) => !x.taken && x.p.state < 2 && (!x.who || x.who === c.a.name)).length
      if (this.building && open > waiting && this.t - since < 0.6) {
        c.kind = 'idle'
        yield* this.idle(c)
        continue
      }
      break
    }
    c.work = false
    if (c.keeper && this.o.keepers) yield* this.park(c)
    else yield* this.leave(c, 0.8)
  }

  // Drift a little toward the work still to open, then look again.
  private *idle(c: Cur): Co {
    const k = this.open(c)
    if (k && this.rnd() < 0.5) {
      const dx = k.at.x - c.x
      const dy = k.at.y - c.y
      const d = Math.hypot(dx, dy) || 1
      const s = Math.min(d - 40, 16 + 22 * this.rnd())
      if (s > 4) yield* this.move(c, { x: c.x + (dx / d) * s, y: c.y + (dy / d) * s }, { speed: 0.45, over: false })
    }
    const until = this.t + 0.08 + 0.1 * this.rnd()
    while (this.t < until && !this.pick(c)) yield
  }

  // ---------- motion ----------

  // A move: ballistic then settling, arcing a little to one side; long moves overshoot a touch and settle back (130 ms:
  // shorter, a 3-6 px settle has too few frames at 60 Hz to start and end gently). A drag (no arc: a box, a copy, the
  // marquee) runs on the symmetric curve, its peak speed a fifth lower. A move that cuts into another (a switch, the
  // visitor) leaves at the agent's own speed and turns (a Hermite term), never from a dead stop.
  private *move(c: Cur, to: Pt | (() => Pt), o: { speed?: number; arc?: boolean; over?: boolean } = {}): Co {
    const from = { x: c.x, y: c.y }
    const target = typeof to === 'function' ? to : () => to
    let p = target()
    const d = Math.hypot(p.x - from.x, p.y - from.y)
    if (d < 0.5) {
      c.x = p.x
      c.y = p.y
      return
    }
    const fast = c.fast
    c.fast = false
    // coming in: once this move ends its pill takes its usual place (whole on screen)
    const inbound = c.inbound
    const dur = moveSecs(d, o.speed ?? (fast ? 1.3 : 1))
    const curve = o.arc === false ? smooth : ease
    const side = o.arc === false ? 0 : (this.rnd() < 0.5 ? -1 : 1) * (0.05 + 0.07 * this.rnd()) * Math.min(d, 600)
    const over = o.over !== false && !fast && d > 260 && this.rnd() < 0.4 ? Math.min(6, 0.012 * d) : 0
    // the speed it has now, capped: ∫ of v0·(1-u)(1-3u) over the move, in px, is v0·dur·u(1-u)²
    const v = Math.hypot(c.vx, c.vy)
    const cap = v > 2500 ? 2500 / v : 1
    const [vx, vy] = [c.vx * cap * dur, c.vy * cap * dur]
    const t0 = this.t
    for (;;) {
      const u = Math.min(1, (this.t - t0) / dur)
      p = target()
      const dx = p.x - from.x
      const dy = p.y - from.y
      const L = Math.hypot(dx, dy) || 1
      const e = curve(u)
      const f = e * (1 + over / L)
      const s = side * Math.sin(Math.PI * e)
      const h = u * (1 - u) * (1 - u)
      c.x = from.x + dx * f - (dy / L) * s + vx * h
      c.y = from.y + dy * f + (dx / L) * s + vy * h
      if (u >= 1) break
      yield
    }
    if (inbound) c.inbound = false
    if (!over) return
    const o2 = { x: c.x, y: c.y }
    const t1 = this.t
    for (;;) {
      yield
      const u = Math.min(1, (this.t - t1) / 0.13)
      p = target()
      c.x = o2.x + (p.x - o2.x) * ease(u)
      c.y = o2.y + (p.y - o2.y) * ease(u)
      if (u >= 1) return
    }
  }

  private *wait(s: number): Co {
    const until = this.t + s
    while (this.t < until) yield
  }

  private *click(c: Cur): Co {
    c.click = this.t
    this.rings.push({ x: c.x, y: c.y, t: this.t, hue: c.a.hue })
    yield* this.wait(0.06)
  }

  private calmDown(c: Cur, kind: string) {
    c.kind = kind
    c.shape = 'arrow'
    c.sel = null
    c.caret = null
    c.flip = false
    c.work = false
    c.pin = null
    c.anchor = null
    c.act = null
  }

  // Out toward the nearest side, far enough that the pill is gone too: the pill keeps the side it is on and rides out
  // with its arrow (never held inside the window).
  private *leave(c: Cur, speed: number): Co {
    this.calmDown(c, 'leave')
    c.rest = null
    const pill = this.look(c.a).pill.w
    c.side = c.po && c.po.x + pill / 2 < 0 ? -1 : 1
    const right = c.x > this.W / 2
    const to = { x: right ? this.W + pill + 40 : -pill - 40, y: Math.max(20, Math.min(this.H - 20, c.y + (this.rnd() - 0.5) * 140)) }
    yield* this.move(c, to, { speed, over: false })
    c.x = -1e4
  }

  private *park(c: Cur): Co {
    this.calmDown(c, 'rest')
    // a plate still landing: wait for it to stand still (its animations read once: reading them flushes style)
    const slot = this.plan?.home(c.a.name)?.closest<HTMLElement>('.hero-slot')
    const landing = slot?.getAnimations().filter((a) => a.playState === 'running') ?? []
    const until = this.t + 1.5
    while (this.t < until && landing.some((a) => a.playState === 'running')) yield
    const spot = this.spot(c)
    if (!spot) return yield* this.leave(c, 0.8)
    c.rest = spot
    yield* this.move(c, spot, { speed: 0.8 })
  }

  // ---------- building the pieces ----------

  private *run(c: Cur, k: Task): Co {
    const p = k.p
    p.r = p.el.getBoundingClientRect()
    p.k = scaleOf(p.el, p.r)
    if (p.kind === 'type') yield* this.typeLine(c, k)
    else if (p.kind === 'box' || p.kind === 'image' || p.kind === 'plate') yield* this.drag(c, p)
    else if (p.kind === 'line') yield* this.pen(c, p, null)
    else if (p.kind === 'dup') yield* this.dup(c, p)
    else if (p.kind === 'read') yield* this.read(c, p)
    else if (p.kind === 'spark') yield* this.spark(c, p)
    else if (p.kind === 'input') yield* this.typeInput(c, p)
    else if (p.kind === 'paste') yield* this.paste(c, p)
    else yield* this.runB1(c, p)
  }

  // A line of text: the i-beam clicks at its start and steps 10-14 px aside; the caret runs ahead, the text revealed up
  // to it. One task a line, so two or three agents type one paragraph at once, each from its own line's start.
  private *typeLine(c: Cur, k: Task): Co {
    const p = k.p
    if (!p.lines) {
      p.lines = measureText(p.el)
      p.typed = p.lines.map(() => 0)
      p.open = p.lines.length
      for (let i = 1; i < p.lines.length; i++) {
        const L = p.lines[i]
        this.tasks.push({ p, i, seq: p.seq, at: { x: L.x0, y: (L.y0 + L.y1) / 2 }, taken: null })
      }
      if (!p.lines.length) return this.done(p)
    }
    const L = p.lines[k.i]
    const y = (L.y0 + L.y1) / 2
    yield* this.move(c, { x: L.x0 - 2, y })
    c.shape = 'ibeam'
    c.flip = true // its pill takes its place beside the line now, not over the line under it while it waits
    yield* this.held(p)
    yield* this.click(c)
    if (p.gone) return
    this.reveal(p, c)
    const n = yield* this.keys(c, L, p.s.cps ?? 60 + 15 * this.rnd(), (n) => (p.typed[k.i] = n))
    p.typed[k.i] = n
    if (--p.open > 0) return
    p.sel = null
    this.done(p)
  }

  // Typing: the characters land at cps, a little uneven, now and then a short pause after a space or a stop (not in
  // machine text: code and answers, 100 a second and up). The i-beam steps aside as the caret starts.
  private *keys(c: Cur, L: Line, cps: number, set: (n: number) => void): Generator<void, number, void> {
    const t0 = this.t
    const x0 = c.x
    const aside = 10 + 4 * this.rnd()
    let next = this.t + 0.4 / cps
    let n = 0
    for (;;) {
      while (this.t >= next && n < L.edges.length) {
        const ch = L.text[n++]
        next += (0.75 + 0.5 * this.rnd()) / cps + (cps < 100 && PUNCT.test(ch) && this.rnd() < 0.05 ? 0.06 + 0.06 * this.rnd() : 0)
      }
      set(n)
      // the step aside runs to its end, however short the text
      const u = (this.t - t0) / 0.14
      c.x = x0 - aside * smooth(u)
      c.caret = { x: n ? L.edges[n - 1] : L.x0, y0: L.y0, y1: L.y1 }
      if (n >= L.edges.length && u >= 1) break
      yield
    }
    c.caret = null
    return n
  }

  // The text shown up to each line's caret: per line a rectangle from the left margin to its caret, in its line's
  // band; the rectangles hang off a spine at the left margin by zero-width bridges, so one polygon holds them all. In
  // the element's own px.
  private clipText(p: Piece) {
    const R = p.lines!
    const { left, top } = p.r
    const k = p.k
    const M = 12 * k
    const L = left - M
    const P = (x: number, y: number) => `${((x - left) / k).toFixed(1)}px ${((y - top) / k).toFixed(1)}px`
    const pts: string[] = []
    R.forEach((r, i) => {
      const n = p.typed[i]
      if (!n) return
      const prev = R[i - 1]
      const next = R[i + 1]
      const b0 = prev ? (prev.y1 + r.y0) / 2 : r.y0 - M
      const b1 = next ? (r.y1 + next.y0) / 2 : r.y1 + M
      const b = r.edges[n - 1]
      pts.push(P(L, b0), P(b, b0), P(b, b1), P(L, b1), P(L, b0))
    })
    this.css(p, 'clip-path', pts.length ? `polygon(${pts.join(',')})` : 'polygon(0 0,0 0,0 0)')
  }

  // A box, a picture or a plate: dragged out from its top-left to its bottom-right with the crosshair (a plate with
  // the grab hand), its size or its data binding on a badge; then it fades in, wipes in, or lands as glass.
  private *drag(c: Cur, p: Piece): Co {
    const r = p.r
    const [a, b] = p.s.back ? [{ x: r.right, y: r.bottom }, { x: r.left, y: r.top }] : [{ x: r.left, y: r.top }, { x: r.right, y: r.bottom }]
    yield* this.move(c, a)
    c.shape = p.kind === 'plate' ? 'grab' : 'cross'
    yield* this.held(p)
    yield* this.click(c)
    c.sel = { x0: a.x, y0: a.y, x1: a.x, y1: a.y, hue: c.a.hue, fill: 0.1, label: p.s.label ?? '', k: p.k, handles: true, a: 1, live: c }
    yield* this.move(c, b, { speed: p.s.speed ?? 0.85, arc: false, over: false })
    c.sel = null
    if (p.gone) return
    p.sel = { ...boxOf(r), hue: c.a.hue, fill: 0, handles: true, a: 1, label: p.s.label ?? '', k: p.k }
    this.reveal(p)
    p.state = 2 // what sits in it may start now
    this.fx.push(this.settleIn(p, p.kind === 'image' ? 0.26 : p.kind === 'plate' ? 0.36 : 0.16))
  }

  // After the drag: a box fades in, a picture wipes in from its top (past its box: a picture may hang outside it), a
  // plate's glass lights (unless the opening lights it). The selection fades after.
  private *settleIn(p: Piece, s: number): Co {
    const op = p.kind === 'box' ? parseFloat(getComputedStyle(p.el).opacity) || 1 : 1
    const w = p.r.width / p.k
    const h = p.r.height / p.k
    const M = Math.max(w, h)
    const lit = p.kind === 'plate' && !p.s.dark
      ? [...p.el.querySelectorAll<HTMLElement>('.hero-lit')].map((el) => [el, parseFloat(getComputedStyle(el).opacity) || 0] as const).filter(([, o]) => o > 0)
      : []
    const t0 = this.t
    for (;;) {
      if (p.gone) return
      const u = smooth((this.t - t0) / s)
      if (p.kind === 'box') this.css(p, 'opacity', String(op * u))
      else if (p.kind === 'image') this.css(p, 'clip-path', `inset(${-M}px ${-M}px ${(h + M - u * (h + 2 * M)).toFixed(1)}px ${-M}px)`)
      else if (p.kind === 'paste') this.css(p, 'clip-path', `inset(-2px -2px ${(h * (1 - u)).toFixed(1)}px -2px)`)
      this.w(() => {
        for (const [el, o] of lit) el.style.opacity = String(o * u)
      })
      if (u >= 1) break
      yield
    }
    this.w(() => {
      for (const [el] of lit) el.style.removeProperty('opacity')
    })
    this.done(p)
    if (p.sel) yield* this.fadeSel(p, p.sel)
  }

  // A pasted block (the rest of a file): the copy cursor clicks at its first line and the block wipes in from its top,
  // selected.
  private *paste(c: Cur, p: Piece): Co {
    yield* this.move(c, pasteAt(p.r))
    c.shape = 'copy'
    yield* this.held(p)
    yield* this.click(c)
    if (p.gone) return
    p.sel = { ...boxOf(p.r), hue: c.a.hue, fill: 0.05, handles: true, a: 1 }
    this.reveal(p)
    p.state = 2
    this.fx.push(this.settleIn(p, PASTE))
    yield* this.wait(0.1)
  }

  // The pen: a rule drawn end to end, or a readout's stroke traced along its own points; the piece's clip follows the
  // pen.
  private *pen(c: Cur, p: Piece, path: Pt[] | null): Co {
    const r = p.r
    const pts = path ?? [{ x: r.left, y: r.top + r.height / 2 }, { x: r.right, y: r.top + r.height / 2 }]
    yield* this.move(c, pts[0])
    c.shape = 'pen'
    yield* this.held(p)
    yield* this.click(c)
    if (p.gone) return
    this.reveal(p)
    const lens = [0]
    for (let i = 1; i < pts.length; i++) lens.push(lens[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y))
    const total = lens.at(-1) || 1
    // 900 px/s (a readout's trace 1200), eased in and out over 40 ms; a long rule takes 0.9 s at most, a trace 0.35 s
    const v = path ? Math.max(1200, total / 0.35) : Math.max(900, total / 0.9)
    const a = Math.min(0.04, total / v)
    const T = total / v + a
    const w = r.width / p.k
    const t0 = this.t
    let i = 1
    let shown = 0
    for (;;) {
      const t = this.t - t0
      const s = t >= T ? total : t < a ? (v * t * t) / (2 * a) : t < T - a ? v * (t - a / 2) : total - (v * (T - t) ** 2) / (2 * a)
      while (i < pts.length - 1 && lens[i] < s) i++
      const f = (s - lens[i - 1]) / (lens[i] - lens[i - 1] || 1)
      c.x = pts[i - 1].x + (pts[i].x - pts[i - 1].x) * f
      c.y = pts[i - 1].y + (pts[i].y - pts[i - 1].y) * f
      if (p.gone) return
      shown = Math.max(shown, Math.min(w, (c.x - r.left) / p.k))
      this.css(p, 'clip-path', `inset(-8px ${(w - shown).toFixed(1)}px -8px -8px)`)
      if (t >= T) break
      yield
    }
    this.done(p)
    yield* this.wait(0.03) // the pen lifts (a still frame) before the next move
  }

  // A copy alt-dragged out of its source: the piece rides from the source's spot to its own.
  private *dup(c: Cur, p: Piece): Co {
    const src = p.s.src!.getBoundingClientRect()
    const r = p.r
    // copies out of one source grab it side by side
    const j = this.pieces.filter((q) => q.s.src === p.s.src && q.seq < p.seq).length
    const grab = { x: src.left + Math.min(18 + 26 * j, src.width - 12), y: src.top + src.height / 2 }
    const dest = { x: r.left + Math.min(18, r.width / 3), y: r.top + r.height / 2 }
    yield* this.move(c, grab)
    c.shape = 'copy'
    yield* this.held(p)
    yield* this.click(c)
    if (p.gone) return
    const place = () => this.css(p, 'translate', `${((c.x - dest.x) / p.k).toFixed(1)}px ${((c.y - dest.y) / p.k).toFixed(1)}px`)
    place()
    this.reveal(p)
    const go = this.move(c, dest, { speed: 0.85, arc: false, over: false })
    while (!go.next().done) {
      if (p.gone) return
      place()
      yield
    }
    this.done(p)
  }

  // A live number: the i-beam selects its box (the badge names its source) and types it digit by digit.
  private *read(c: Cur, p: Piece, again = false): Co {
    let L = measureText(p.el)[0]
    if (!L) return this.done(p)
    // again (a pulse): the number is on show, so the pill comes in on its left, where it stays while it types
    if (again) c.pin = 'l'
    yield* this.move(c, { x: L.x0 - 3, y: (L.y0 + L.y1) / 2 })
    c.pin = null
    c.shape = 'ibeam'
    c.flip = true
    yield* this.held(p)
    // the number may have ticked meanwhile
    p.r = p.el.getBoundingClientRect()
    p.lines = measureText(p.el)
    p.typed = p.lines.map(() => 0)
    L = p.lines[0] ?? L
    const r = p.r
    yield* this.click(c)
    if (p.gone) return
    if (again) p.state = 0
    this.reveal(p)
    // (in a pulse the plate's own selection carries the badge)
    const sel: Sel = { x0: r.left - 3, y0: r.top - 2, x1: r.right + 3, y1: r.bottom + 2, hue: c.a.hue, fill: 0.06, label: again ? undefined : p.s.label, handles: true, a: 1 }
    p.sel = sel
    yield* this.keys(c, L, 60 + 15 * this.rnd(), (n) => {
      p.typed[0] = n
      if (!p.gone) this.clipText(p)
    })
    if (p.gone) return
    this.done(p)
    this.fx.push(this.fadeSel(p, sel))
  }

  private *fadeSel(p: Piece | null, sel: Sel): Co {
    const t0 = this.t
    while (this.t - t0 < 0.16) {
      sel.a = 1 - smooth((this.t - t0) / 0.16)
      yield
    }
    sel.a = 0
    if (p?.sel === sel) p.sel = null
  }

  // A readout traced by the pen along its own drawn line (line and step readouts), or swept across (the others).
  private *spark(c: Cur, p: Piece): Co {
    const r = p.r
    const pts = traceOf(p.el.querySelector('canvas'))
    yield* this.pen(c, p, pts?.map((q) => ({ x: r.left + q.x * r.width, y: r.top + q.y * r.height })) ?? null)
  }

  // The builder box on a later visit: an agent types the sentence into it.
  private *typeInput(c: Cur, p: Piece): Co {
    const input = p.el as HTMLInputElement
    const text = p.value ?? ''
    const r = p.r
    const cs = getComputedStyle(input)
    const g = document.createElement('canvas').getContext('2d')!
    g.font = cs.font
    const x0 = r.left + (parseFloat(cs.paddingLeft) || 0) * p.k
    const y = r.top + r.height / 2
    const lh = (parseFloat(cs.fontSize) || 16) * 1.2 * p.k
    // the line as the caret will walk it (an input's text has no layout of its own to measure)
    const L: Line = { y0: y - lh / 2, y1: y + lh / 2, x0, text, edges: [] }
    for (let i = 1; i <= text.length; i++) L.edges.push(Math.min(r.right - 90 * p.k, x0 + g.measureText(text.slice(0, i)).width * p.k))
    yield* this.move(c, { x: x0, y })
    c.shape = 'ibeam'
    yield* this.click(c)
    p.state = 1
    c.flip = true
    yield* this.keys(c, L, p.s.cps ?? 60 + 15 * this.rnd(), (n) => {
      this.w(() => {
        if (input.value.length !== n) input.value = text.slice(0, n)
      })
    })
    this.done(p)
  }

  // B1: argyro clicks into the box (the opening's clock starts there) and the sentence types itself on that clock;
  // meanwhile argyro heads for Ask and presses it as the opening's send key dips. The piece is shown once the
  // sentence is in (the result line may be typed) and done once the plate is lit.
  private *runB1(c: Cur, p: Piece): Co {
    const b = p.s.b1!
    const r = b.input.getBoundingClientRect()
    const pad = parseFloat(getComputedStyle(b.input).paddingLeft) || 0
    const at = { x: r.left + pad * scaleOf(b.input, r) + 2, y: r.top + r.height / 2 }
    yield* this.move(c, at)
    c.shape = 'ibeam'
    c.click = this.t
    this.rings.push({ x: c.x, y: c.y, t: this.t, hue: c.a.hue })
    this.b1 = { at: this.t, b1: b }
    b.start()
    p.state = 1
    const s0 = this.t
    this.fx.push((function* (sw: Swarm): Co {
      while (sw.t < s0 + b.T.typed / 1000) yield
      if (p.gone) return
      p.state = 2
      while (sw.t < s0 + b.T.lit / 1000) yield
      sw.done(p)
    })(this))
    const until = (ms: number) => this.wait(s0 + ms / 1000 - this.t)
    c.flip = true
    const aside = this.move(c, { x: at.x - 12, y: at.y + 1 }, { speed: 1.6, arc: false, over: false })
    while (!aside.next().done) yield
    const key = b.send.getBoundingClientRect()
    const to = { x: key.left + key.width * 0.5, y: key.top + key.height * 0.62 }
    // on Ask 30 ms before the key dips
    yield* until(b.T.press - 30 - moveSecs(Math.hypot(to.x - c.x, to.y - c.y)) * 1000)
    c.flip = false
    c.shape = 'arrow'
    yield* this.move(c, to)
    yield* until(b.T.press - 25)
    c.click = this.t
    this.rings.push({ x: c.x, y: c.y, t: this.t, hue: c.a.hue })
    yield* this.wait(0.12)
  }

  // ---------- the pieces' states ----------

  // A DOM write: inside a frame it waits until the frame's reads are done, so a read never forces a layout.
  private w(f: () => void) {
    if (this.stepping) this.writes.push(f)
    else f()
  }

  private css(p: Piece, prop: string, v: string) {
    p.props.add(prop)
    this.w(() => {
      if (p.el.style.getPropertyValue(prop) !== v) p.el.style.setProperty(prop, v)
    })
  }

  private hide(p: Piece) {
    const props = [...p.props]
    p.props.clear()
    this.w(() => {
      for (const prop of props) p.el.style.removeProperty(prop)
      p.el.dataset.sw = 'off'
    })
    p.state = 0
    p.sel = null
  }

  // Shown, being built: the reveal's first frame goes on before the piece shows.
  private reveal(p: Piece, c?: Cur) {
    if (p.kind === 'type' || p.kind === 'read') {
      p.lines ??= measureText(p.el)
      if (p.typed.length !== p.lines.length) p.typed = p.lines.map(() => 0)
      if (p.lines.length) this.clipText(p)
      if (c && p.kind === 'type') p.sel ??= { x0: p.r.left - 4, y0: p.r.top - 3, x1: p.r.right + 4, y1: p.r.bottom + 3, hue: c.a.hue, fill: 0, handles: false, a: 0.7 }
    } else if (p.kind === 'line' || p.kind === 'spark') this.css(p, 'clip-path', 'inset(-8px 100% -8px -8px)')
    else if (p.kind === 'box') this.css(p, 'opacity', '0')
    else if (p.kind === 'image' || p.kind === 'paste') this.css(p, 'clip-path', 'inset(0 0 100% 0)')
    if (p.state < 1) p.state = 1
    this.w(() => delete p.el.dataset.sw)
  }

  private done(p: Piece) {
    if (p.gone) return
    this.settle(p)
    p.state = 3
  }

  private settle(p: Piece) {
    const props = [...p.props]
    p.props.clear()
    this.w(() => {
      for (const prop of props) p.el.style.removeProperty(prop)
      delete p.el.dataset.sw
      if (p.kind === 'input' && p.value !== undefined) (p.el as HTMLInputElement).value = p.value
    })
  }

  // An agent stops what it does; work it leaves unfinished goes back to the others (a line to be typed again).
  private drop(c: Cur) {
    c.co?.return()
    c.co = null
    const k = c.task
    if (k && !k.p.gone && k.p.state < 3) {
      k.taken = null
      if (k.p.typed.length > k.i) k.p.typed[k.i] = 0
    }
    c.task = null
    c.rest = null
    this.calmDown(c, 'enter')
  }

  // Everything shows at once (and a clear ends); B1 plays out fast; the others leave at 1.6.
  private finishNow(leave: boolean) {
    if (this.waiting) this.loadStage(this.waiting.plan)
    if (this.b1) this.b1.b1.hurry()
    else this.pieces.find((p) => p.kind === 'b1' && p.state < 3)?.s.b1?.skip()
    for (const c of this.cursors) if ((c.task && c.task.p.state < 3) || c.kind === 'clear' || c.kind === 'pulse') this.drop(c)
    if (this.clearing) this.endClear()
    for (const p of this.pieces) if (p.state < 3) this.done(p)
    for (const p of this.pieces) p.sel = null
    this.fx = []
    this.tasks = []
    this.queue = []
    this.pulsing = false
    if (this.building) this.built()
    this.phase = 'rest'
    if (!leave) return
    for (const c of this.cursors) {
      if (c.kind === 'leave' || (c.rest && !c.co)) continue
      c.co?.return()
      c.co = c.keeper && this.o.keepers ? this.park(c) : this.leave(c, 1.6)
    }
    this.kick()
  }

  // ---------- the clear ----------

  private startClear(old: Piece[], root: HTMLElement | null) {
    root?.setAttribute('data-leaving', '')
    for (const p of old) if (p.state > 0) p.r = p.el.getBoundingClientRect()
    const shown = old.filter((p) => p.state > 0)
    this.clearing = { pieces: old, sel: null, root, t0: this.t }
    this.phase = 'clear'
    // The content's box, and the agent nearest one of its corners (a keeper, when there is one).
    const box = shown.reduce<Box>((b, p) => ({ x0: Math.min(b.x0, p.r.left), y0: Math.min(b.y0, p.r.top), x1: Math.max(b.x1, p.r.right), y1: Math.max(b.y1, p.r.bottom) }),
      { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity })
    const corners = [{ x: box.x0 - 12, y: box.y0 - 12 }, { x: box.x1 + 12, y: box.y0 - 12 }, { x: box.x0 - 12, y: box.y1 + 12 }, { x: box.x1 + 12, y: box.y1 + 12 }]
    let c: Cur | null = null
    let i = 0
    let bd = Infinity
    for (const x of this.cursors) {
      if (!this.inside(x) || x.kind === 'leave' || x.task) continue
      for (let j = 0; j < 4; j++) {
        const d = Math.hypot(corners[j].x - x.x, corners[j].y - x.y) - (x.rest ? 200 : 0)
        if (d < bd) {
          bd = d
          c = x
          i = j
        }
      }
    }
    if (!c) {
      const name = this.queue.shift() ?? AGENTS.find((a) => !this.cursors.some((x) => x.a.name === a.name))?.name ?? AGENTS[1].name
      c = this.come(name, { x: corners[i].x < this.W / 2 ? -30 : this.W + 30, y: corners[i].y }, corners[i].x)
    }
    const cur = c
    this.drop(cur)
    cur.keeper = this.o.keepers && !!this.plan?.keepers.includes(cur.a.name)
    cur.co = (function* (sw: Swarm): Co {
      yield* sw.clearRun(cur, corners[i], corners[3 - i])
      yield* sw.life(cur)
    })(this)
  }

  // From a corner just outside the old stage to the opposite one at 1.3: what the marquee touches shows a selection,
  // then drops and fades.
  private *clearRun(c: Cur, a: Pt, b: Pt): Co {
    const cl = this.clearing
    if (!cl) return
    c.kind = 'clear'
    c.shape = 'cross'
    c.work = true
    const sel: Sel = { x0: a.x, y0: a.y, x1: c.x, y1: c.y, hue: c.a.hue, fill: 0.07, handles: false, a: 1, live: c }
    cl.sel = sel
    const hit = new Set<Piece>()
    const touch = () => {
      const m = { x0: Math.min(a.x, c.x), y0: Math.min(a.y, c.y), x1: Math.max(a.x, c.x), y1: Math.max(a.y, c.y) }
      for (const p of cl.pieces) {
        if (hit.has(p) || p.state === 0 || !meets(m, boxOf(p.r))) continue
        hit.add(p)
        this.fx.push(this.vanish(p, c.a.hue))
      }
    }
    // what it has not touched by 85 % of the way goes then, so the clear ends as the marquee does
    const rest = () => {
      for (const p of cl.pieces) {
        if (hit.has(p) || p.state === 0) continue
        hit.add(p)
        this.fx.push(this.vanish(p, c.a.hue))
      }
    }
    const t0 = this.t
    const T = moveSecs(Math.hypot(b.x - c.x, b.y - c.y), 1.3)
    const go = this.move(c, b, { speed: 1.3, arc: false, over: false })
    while (!go.next().done) {
      if (this.clearing !== cl) return
      touch()
      if (this.t - t0 >= 0.85 * T) rest()
      yield
    }
    touch()
    rest()
    sel.live = undefined
    sel.x1 = c.x
    sel.y1 = c.y
    yield* this.fadeSel(null, sel)
    if (cl.sel === sel) cl.sel = null
    this.calmDown(c, 'enter')
  }

  // Touched: a selection shows, and the piece drops 2 % and fades with it (120 ms), then hides.
  private *vanish(p: Piece, hue: string): Co {
    p.sel = { ...boxOf(p.r, 2), hue, fill: 0, handles: false, a: 1 }
    const t0 = this.t
    for (;;) {
      const u = Math.min(1, (this.t - t0) / 0.12)
      this.css(p, 'opacity', String(1 - smooth(u)))
      this.css(p, 'scale', String(1 - 0.02 * smooth(u)))
      if (p.sel) p.sel.a = 1 - u
      if (u >= 1) break
      yield
    }
    this.hide(p)
    const cl = this.clearing
    if (cl?.pieces.every((q) => q.state === 0)) this.endClear()
  }

  private endClear() {
    const cl = this.clearing
    if (!cl) return
    for (const p of cl.pieces) this.hide(p)
    cl.root?.removeAttribute('data-leaving')
    if (cl.sel) cl.sel.a = 0
    this.clearing = null
    this.phase = this.building ? 'build' : 'rest'
  }

  // ---------- keepers ----------

  // Where no resting agent may sit: every word and number on screen, built or behind, and every plate whole (its
  // live line and ring stay clean: a keeper waits beside its plate, never on it).
  private keepOut(): Box[] {
    const out: Box[] = []
    for (const p of this.pieces) if (p.kind !== 'plate' && p.kind !== 'spark' && p.kind !== 'b1') out.push(boxOf(p.r, 2))
    for (const el of document.querySelectorAll('.hero-slot')) {
      const r = el.getBoundingClientRect()
      if (r.width > 0 && r.bottom > 0 && r.top < this.H && r.right > 0 && r.left < this.W) out.push(boxOf(r, 6))
    }
    for (const el of this.plan?.root?.querySelectorAll('.hero-pl-name, .hero-pl-time, .hero-pl-value, .hero-pl-stat') ?? []) {
      const r = el.getBoundingClientRect()
      if (r.width > 0 && el.textContent) out.push(boxOf(r, 3))
    }
    return out
  }

  // The agent's footprint at rest: its arrow and its pill.
  private foot(c: Cur, q: Pt): Box {
    const w = this.look(c.a).pill.w
    return { x0: q.x - 4, y0: q.y - 4, x1: q.x + 13 * this.z + w + 4, y1: q.y + (16 + PILL_H) * this.z + 4 }
  }

  // A free rest spot beside the keeper's object (or the nearest free one): whole on screen, over no words, 36 px from
  // the others, pills apart; not near the point to avoid, and (a pulse there) off the box to keep clear.
  private spot(c: Cur, avoid: Pt | null = null, away: Box | null = null): Pt | null {
    const home = this.plan?.home(c.a.name)
    const R = home?.getBoundingClientRect()
    if (!R || !R.width) return null
    const out = this.keepOut()
    const others = this.cursors.filter((x) => x !== c && x.rest).map((x) => x.rest!)
    const pw = this.look(c.a).pill.w
    const cy = R.top + R.height / 2
    const tries: Pt[] = [
      { x: R.right + 10, y: cy - 10 },
      { x: R.right + 10, y: R.top + 4 },
      { x: R.left + 14, y: R.bottom + 8 },
      { x: R.right - pw - 30, y: R.bottom + 8 },
      { x: R.left - pw - 30, y: cy - 10 },
      { x: R.left + 14, y: R.top - 44 },
    ]
    for (let n = 1; n <= 6; n++) {
      for (let a = 0; a < 12; a++) {
        const ang = (a / 12) * Math.PI * 2
        tries.push({ x: R.left + R.width / 2 + Math.cos(ang) * (R.width / 2 + 30 * n), y: cy + Math.sin(ang) * (R.height / 2 + 26 * n) })
      }
    }
    const ok = (q: Pt) => {
      const f = this.foot(c, q)
      if (f.x0 < 4 || f.y0 < 4 || f.x1 > this.W - 4 || f.y1 > this.H - 4) return false
      if (out.some((b) => meets(f, b))) return false
      if (avoid && Math.hypot(avoid.x - q.x, avoid.y - q.y) < 100) return false
      if (away && meets(f, away)) return false
      return others.every((o) => Math.hypot(o.x - q.x, o.y - q.y) >= 36 && !meets(f, this.foot(c, o)))
    }
    const near = tries.find(ok)
    if (near) return near
    // No room beside it (a phone's chapter is dense): the free spot nearest to it anywhere on screen.
    const cx = R.left + R.width / 2
    const d = (q: Pt) => (q.x - cx) ** 2 + (q.y - cy) ** 2
    const grid: Pt[] = []
    for (let y = 8; y < this.H; y += 16) for (let x = 8; x < this.W; x += 16) grid.push({ x, y })
    return grid.sort((a, b) => d(a) - d(b)).find(ok) ?? null
  }

  // Tending (every 3.5-6.5 s) and pulses (every 14-20 s, not on phones) while the visitor reads.
  private schedule() {
    clearTimeout(this.timers.tend)
    clearTimeout(this.timers.pulse)
    if (!this.o.keepers || this.o.freeze !== null) return
    this.timers.tend = window.setTimeout(this.tend, (3.5 + 3 * this.rnd()) * 1000)
    this.timers.pulse = window.setTimeout(this.pulse, (14 + 6 * this.rnd()) * 1000)
  }

  private calm(idle: number) {
    return !this.dead && !this.building && !this.clearing && !this.pulsing && document.visibilityState === 'visible' &&
      performance.now() - this.ptr.t > idle * 1000
  }

  // What an act keeps its badge, its hold and its pills off: a box per line of text on screen, every control and the
  // live strip whole, and every readout (the live lines stay clean); but the element given. Read once when the act
  // starts, never in a frame.
  private words(except: Element | null): Box[] {
    const out: Box[] = []
    const range = document.createRange()
    const seen = (r: DOMRect) => r.width > 1 && r.bottom > 0 && r.top < this.H && r.right > 0 && r.left < this.W
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => {
        if (n.nodeType === Node.TEXT_NODE) return n.nodeValue?.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP
        const el = n as HTMLElement
        if (el === except || el === this.cv || el.hasAttribute('inert') || el.dataset.sw) return NodeFilter.FILTER_REJECT
        if (el.matches('button, input, canvas, .btn, .chip, .home-strip, .hero-ink-box')) {
          const r = el.getBoundingClientRect()
          if (seen(r)) out.push(boxOf(r, 2))
          if (!el.matches('button, .btn, .chip')) return NodeFilter.FILTER_REJECT // the strip's list moves: the strip whole
        }
        return NodeFilter.FILTER_SKIP
      },
    })
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      range.selectNodeContents(n)
      for (const r of range.getClientRects()) if (seen(r)) out.push(boxOf(r, 2))
    }
    return out
  }

  // The first box whole in the window over none of the others, else the one over the fewest.
  private least(tries: Box[], K: Box[]): Box {
    let best = tries[0]
    let cost = Infinity
    for (const b of tries) {
      let n = within(b, this.W, this.H) ? 0 : 100
      for (const k of K) if (meets(b, k)) n++
      if (!n) return b
      if (n < cost) {
        cost = n
        best = b
      }
    }
    return best
  }

  // An act's badge, measured at the label's widest and drawn left-aligned there: right of the box on its own row, else
  // over it, else under it, else (a plate's) inside its foot, else left of it; the first over no word.
  private badgeAt(S: Box, text: string, K: Box[], inside: boolean): Box {
    const z = this.z
    this.g.font = `${10.5 * z}px ${MONO}`
    const w = Math.round(this.g.measureText(text).width + 14 * z)
    const h = Math.round(16 * z)
    const cx = (S.x0 + S.x1) / 2
    const cy = (S.y0 + S.y1) / 2
    const at = (x: number, y: number): Box => ({ x0: Math.round(x), y0: Math.round(y), x1: Math.round(x) + w, y1: Math.round(y) + h })
    const tries = [at(S.x1 + 6 * z, cy - h / 2), at(cx - w / 2, S.y0 - 4 * z - h), at(cx - w / 2, S.y1 + 4 * z)]
    if (inside) tries.push(at(cx - w / 2, S.y1 - 8 * z - h))
    tries.push(at(S.x0 - 6 * z - w, cy - h / 2))
    return this.least(tries, K)
  }

  // The place for an act's pill while it drags across S: the first of over-right, under-left, over-left and
  // under-right that keeps off S, the words, the badge and the still pills at both ends of the drag.
  private dragKey(c: Cur, S: Box, act: Act, at: Box): string {
    const { w, h } = this.look(c.a).pill
    const block = this.block(c, act, at)
    const free = (k: string, p: Pt) => {
      const o = this.off(c, k)
      const b = { x0: p.x + o.x, y0: p.y + o.y, x1: p.x + o.x + w, y1: p.y + o.y + h }
      return within(b, this.W, this.H) && !meets(b, S) && !block.some((q) => meets(b, q))
    }
    const ends = [{ x: S.x0, y: S.y0 }, { x: S.x1, y: S.y1 }]
    const keys = ['ra', 'l', 'la', 'r']
    return keys.find((k) => ends.every((p) => free(k, p))) ?? keys.find((k) => free(k, ends[0])) ?? 'ra'
  }

  // A tend's pill while its agent selects the number: beside it (left of it on its row, under it, over it, right of
  // the badge; then a row or a pill's width further out), clear of the words, the number, the badge and the still
  // pills; else the place over the fewest.
  private anchorAt(c: Cur, S: Box, act: Act, at: Box): Pt {
    const z = this.z
    const { w, h } = this.look(c.a).pill
    const cy = (S.y0 + S.y1) / 2
    const box = (x: number, y: number): Box => ({ x0: Math.round(x), y0: Math.round(y), x1: Math.round(x) + w, y1: Math.round(y) + h })
    const tries: Box[] = []
    for (const d of [0, 22 * z, 44 * z]) {
      tries.push(
        box(S.x0 - 8 * z - w - 2 * d, cy - h / 2),
        box(S.x0, S.y1 + 3 * z + d),
        box(S.x0, S.y0 - 3 * z - h - d),
        box(at.x1 + 6 * z + 2 * d, cy - h / 2),
        box(S.x1 - w, S.y1 + 3 * z + d),
        box(S.x1 - w, S.y0 - 3 * z - h - d),
      )
    }
    const b = this.least(tries, [...this.block(c, act, at), S])
    return { x: b.x0, y: b.y0 }
  }

  // The pill's place at the box's top-left corner that keeps off the box and lies nearest the anchor.
  private nearKey(c: Cur, S: Box, anchor: Pt): string {
    const { w, h } = this.look(c.a).pill
    let best = 'l'
    let bd = Infinity
    for (const k of ['l', 'la', 'ra', 'r']) {
      const o = this.off(c, k)
      const b = { x0: S.x0 + o.x, y0: S.y0 + o.y, x1: S.x0 + o.x + w, y1: S.y0 + o.y + h }
      const d = Math.hypot(b.x0 - anchor.x, b.y0 - anchor.y)
      if (!meets(b, S) && d < bd) {
        bd = d
        best = k
      }
    }
    return best
  }

  // Where an agent holds an act's selection, and its pill's place there: the nearest spot to the box's far corner
  // (on a 12 px grid, up to 160 px left, 200 px right, 48 px up and 120 px down) where its cursor and its pill cover
  // no word, nor the number, the badge, a still pill or the places kept for the others. Read when the act starts.
  private holdAt(c: Cur, S: Box, act: Act, at: Box, keep: Box[]): { p: Pt; k: string } {
    const z = this.z
    const { w, h } = this.look(c.a).pill
    const block = [...this.block(c, act, at), ...keep]
    if (act.S) block.push(act.S)
    const free = (b: Box) => within(b, this.W, this.H) && !block.some((q) => meets(b, q))
    const fit = (p: Pt) => {
      if (!free({ x0: p.x - 9 * z, y0: p.y - 9 * z, x1: p.x + 14 * z, y1: p.y + 20 * z })) return undefined
      return ['r', 'l', 'ra', 'la'].find((k) => {
        const o = this.off(c, k)
        return free({ x0: p.x + o.x, y0: p.y + o.y, x1: p.x + o.x + w, y1: p.y + o.y + h })
      })
    }
    const tries: Pt[] = []
    for (let dy = -48; dy <= 120; dy += 12) for (let dx = -160; dx <= 200; dx += 12) tries.push({ x: S.x1 + dx * z, y: S.y1 + dy * z })
    const d = (p: Pt) => Math.hypot(p.x - S.x1, 1.5 * (p.y - S.y1))
    tries.sort((a, b) => d(a) - d(b))
    for (const p of tries) {
      const k = fit(p)
      if (k) return { p, k }
    }
    return { p: { x: S.x1, y: S.y1 }, k: 'r' }
  }

  // One keeper tends one live number, each keeper in turn (the one that tended longest ago): its own plate's number
  // first unless it tended that in the last 20 s, then one that changed in the last 8 s, then one not tended in the
  // last 20 s, the nearer first; never the number before (when there is another).
  private tend = () => {
    this.timers.tend = window.setTimeout(this.tend, (3.5 + 3 * this.rnd()) * 1000)
    if (!this.calm(1.2)) return
    const keepers = this.cursors.filter((c) => c.rest && !c.co)
    // the box of each number's text, not of its element (a value's element may run the plate's whole width)
    const range = document.createRange()
    const nums = (this.plan?.roots ?? []).flatMap((r) => [...r.querySelectorAll<HTMLElement>('[data-live]')]).flatMap((el) => {
      if (!el.textContent?.trim() || el.closest('[data-sw], [inert], .home-marquee')) return []
      range.selectNodeContents(el)
      const r = range.getBoundingClientRect()
      return r.width > 0 && r.left > 8 && r.right < this.W - 8 && r.top > 8 && r.bottom < this.H - 40 ? [{ el, r }] : []
    })
    if (!keepers.length || !nums.length) return
    keepers.sort((a, b) => (this.turns.get(a.a.name) ?? 0) - (this.turns.get(b.a.name) ?? 0))
    const c = keepers[0]
    const mine = this.plan?.home(c.a.name)
    const home = mine?.closest('.hero-slot') ?? mine ?? null // its plate, or the object it rests by
    const now = performance.now()
    const since = (el: Element) => now - (this.tendAt.get(el) ?? -1e9)
    const score = ({ el, r }: { el: HTMLElement; r: DOMRect }) => (home?.contains(el) && since(el) > 20_000 ? 4 : 0) +
      (now - (this.changed.get(el) ?? -1e9) < 8000 ? 2 : 0) + (since(el) > 20_000 ? 1 : 0) - (el === this.tended.el ? 9 : 0) -
      Math.hypot(r.left - c.x, r.top - c.y) / 400 + 0.3 * this.rnd()
    const { el, r } = nums.map((q) => ({ ...q, s: score(q) })).sort((a, b) => b.s - a.s)[0]
    this.tendAt.set(el, now)
    this.turns.set(c.a.name, now)
    this.tended = { el, who: c.a.name }
    // the badge: the number's source and its age, the real time since it last changed on the page, ticking while it
    // shows ("ETH pools · 0.4 s")
    const src = (el.dataset.live ?? '').split(' · ')[0]
    const label = () => {
      const t = this.changed.get(el)
      if (t === undefined) return src
      const age = Math.max(0, (performance.now() - t) / 1000)
      return `${src} · ${age < 10 ? age.toFixed(1) + ' s' : age < 90 ? Math.round(age) + ' s' : Math.round(age / 60) + ' min'}`
    }
    const S = { x0: r.left - 4, y0: r.top - 3, x1: r.right + 4, y1: r.bottom + 3 }
    const act: Act = { K: this.words(el), S }
    const at = this.badgeAt(S, label() + '0', act.K, false)
    c.kind = 'tend'
    c.co = this.select(c, S, label, 0.7, 'tend', true, act, at, this.holdAt(c, S, act, at, []), this.anchorAt(c, S, act, at))
    this.kick()
  }

  // Select a box: to its top-left corner, click, drag to its far corner, let go, and step on to its hold spot when
  // the corner is not that (H: where its cursor and pill cover no word); hold; the selection fades; back to rest. A
  // tend's pill stands at its anchor beside the number while the box is dragged; else it holds one place beside the
  // tip that is clear at both ends of the drag. The badge waits until the box has most of its height.
  private *select(c: Cur, S: Box, label: Sel['label'], hold: number, kind: string, back: boolean, act: Act, at: Box, H: { p: Pt; k: string }, anchor: Pt | null): Co {
    c.kind = kind
    c.work = true
    c.act = act
    // on the way, its pill takes the side it will have at the corner: off the box, nearest its anchor, which it
    // makes for over the last 60 px
    c.pin = anchor ? this.nearKey(c, S, anchor) : this.dragKey(c, S, act, at)
    c.anchor = anchor && { p: anchor, at: { x: S.x0, y: S.y0 } }
    yield* this.move(c, { x: S.x0, y: S.y0 })
    c.shape = kind === 'pulse' ? 'grab' : 'cross'
    yield* this.click(c)
    const sel: Sel = { x0: S.x0, y0: S.y0, x1: c.x, y1: c.y, hue: c.a.hue, fill: 0.08, label, handles: true, a: 1, live: c, at, fb: S }
    c.sel = sel
    yield* this.move(c, { x: S.x1, y: S.y1 }, { speed: 0.85, arc: false, over: false })
    sel.live = undefined
    sel.x1 = S.x1
    sel.y1 = S.y1
    c.anchor = null
    c.pin = H.k
    if (Math.hypot(H.p.x - c.x, H.p.y - c.y) > 2) {
      c.shape = 'arrow'
      yield* this.move(c, H.p, { speed: 0.9, over: false })
    }
    yield* this.wait(hold)
    c.shape = 'arrow'
    yield* this.fadeSel(null, sel)
    c.sel = null
    c.work = false
    c.act = null
    c.pin = null
    c.kind = 'rest'
    if (back && c.rest) yield* this.move(c, c.rest, { speed: 0.8 })
  }

  // A pulse: three agents refresh one plate (one selects it, then one types its reading again and one traces its
  // readout again while the selection holds); never the plate before (when there is another), never during a tend.
  // A keeper resting on the plate that is its own tool leads the select from there and goes back; any other keeper
  // there steps aside until it is over. The others come in, the first from the nearer side, the next from the top,
  // the last from the bottom, and leave. The selection is held clear of where the other two work.
  private pulse = () => {
    this.timers.pulse = window.setTimeout(this.pulse, (14 + 6 * this.rnd()) * 1000)
    if (this.o.phone || !this.calm(3)) return
    if (this.cursors.some((c) => c.kind === 'tend')) {
      clearTimeout(this.timers.pulse)
      this.timers.pulse = window.setTimeout(this.pulse, 1500)
      return
    }
    const plan = this.plan
    const live = (plan?.plates?.() ?? []).filter((s) => s.isConnected && !s.closest('[data-sw], [inert]') && s.querySelector('.hero-pl-value')?.textContent)
    const slots = live.length > 1 ? live.filter((s) => s !== this.pulsed) : live
    const slot = slots[Math.floor(this.rnd() * slots.length)]
    if (!slot) return
    this.pulsed = slot
    const slug = slot.dataset.slug ?? ''
    const face = slot.querySelector<HTMLElement>('.hero-face') ?? slot
    const value = slot.querySelector<HTMLElement>('.hero-pl-value')!
    const ink = slot.querySelector<HTMLElement>('.hero-ink-box')
    const F = boxOf(face.getBoundingClientRect())
    const act: Act = { K: this.words(null), S: null }
    // where the reader's pill stands (left of the reading) and where the tracer's rides (along the readout, under it)
    const vr = value.getBoundingClientRect()
    const ir = ink?.getBoundingClientRect()
    const keep: Box[] = [{ x0: vr.left - 200, y0: vr.top - 4, x1: vr.left, y1: vr.bottom + 4 }]
    if (ir) keep.push({ x0: ir.left - 20, y0: ir.top, x1: ir.right + 180, y1: ir.bottom + 40 })
    const label = binding(slug)
    const at = this.badgeAt(F, label, act.K, true)
    const on = this.cursors.filter((c) => c.rest && !c.co && c.rest.x > F.x0 && c.rest.x < F.x1 && c.rest.y > F.y0 && c.rest.y < F.y1)
    // the plate's own tool, if it keeps this chapter, leads the select from where it rests (beside the plate) and goes back
    const own = this.cursors.find((c) => c.rest && !c.co && c.a.name === slug) ?? null
    const aside: { c: Cur; home: Pt }[] = []
    for (const k of on) {
      if (k === own) continue
      const s = this.spot(k, null, F)
      if (!s) continue
      aside.push({ c: k, home: k.rest! })
      k.rest = s
      k.co = this.move(k, s, { speed: 0.8 })
    }
    const free = AGENTS.map((a) => a.name).filter((n) => !this.cursors.some((c) => c.a.name === n))
    for (let i = free.length - 1; i > 0; i--) {
      const j = Math.floor(this.rnd() * (i + 1))
      ;[free[i], free[j]] = [free[j], free[i]]
    }
    const n = ink ? 3 : 2
    const lead = own ? null : free.includes(slug) ? slug : free[0]
    const names = (lead ? [lead, ...free.filter((x) => x !== lead)] : free).slice(0, own ? n - 1 : n)
    const piece = (el: HTMLElement, kind: Kind): Piece => {
      const r = el.getBoundingClientRect()
      return {
        s: { el, kind, label: value.dataset.live }, el, kind, rank: 0, deps: [], est: 0, dur: 0, tail: 0, state: 3, taken: true, early: false, gone: false, r, k: scaleOf(el, r),
        lines: null, typed: [], open: 0, props: new Set(), sel: null, stage: false, seq: 0,
      }
    }
    this.pulsing = true
    let left = names.length + (own ? 1 : 0)
    // a pulse is over when each of its agents is done or dropped; who stepped aside goes back, on the same chapter
    const over = () => {
      if (--left > 0) return
      this.pulsing = false
      if (this.plan !== plan) return
      for (const { c, home } of aside) {
        if (c.co || !c.rest) continue
        c.rest = home
        c.co = this.move(c, home, { speed: 0.8 })
      }
      this.kick()
    }
    // the selector's hold, read now (not in a frame); the keepers stepping aside keep theirs
    for (const { c } of aside) keep.push(this.foot(c, c.rest!))
    let H: { p: Pt; k: string } | null = null
    const job = (c: Cur, j: number): Co => j === 0 ? this.select(c, F, label, 0.9, 'pulse', c === own, act, at, H ?? this.holdAt(c, F, act, at, keep), null)
      : j === 1 ? this.read(c, piece(value, 'read'), true) : this.spark(c, piece(ink!, 'spark'))
    const run = (c: Cur, j: number, delay: number) => (function* (sw: Swarm): Co {
      try {
        yield* sw.wait(delay)
        c.work = true
        c.kind = 'pulse'
        c.act = act
        yield* job(c, j)
      } finally {
        c.act = null
        over()
      }
      if (c !== own) yield* sw.leave(c, 0.8)
    })(this)
    if (own) {
      own.kind = 'pulse' // from now: a switch or the visitor's input drops it
      H = this.holdAt(own, F, act, at, keep)
      own.co = run(own, 0, 0)
    }
    // the reader and the tracer set off so they arrive as the select's drag ends
    const late = own ? 0.3 : 0.45
    names.forEach((name, i) => {
      const j = own ? i + 1 : i
      const r = [face, value, ink ?? value][j].getBoundingClientRect()
      const from = j === 0 ? { x: r.left < this.W / 2 ? -30 : this.W + 30, y: r.top + r.height / 2 } : { x: r.left + r.width / 2, y: j === 1 ? -30 : this.H + 30 }
      const c = this.come(name, from, r.left)
      c.kind = 'pulse'
      if (!j) H = this.holdAt(c, F, act, at, keep)
      c.co = run(c, j, j ? late + 0.1 * (j - 1) : 0)
    })
    this.kick()
  }

  // ---------- the visitor ----------

  private onInput = () => {
    this.finish()
  }

  private onFocus = (e: FocusEvent) => {
    if (e.target instanceof Element && e.target.closest('[data-sw]')) this.finish()
  }

  // A keeper within 70 px of the visitor's pointer slides to its next free spot.
  private onPointer = (e: PointerEvent) => {
    this.ptr.t = performance.now()
    if (e.pointerType === 'touch') return
    for (const c of this.cursors) {
      if (c.co || !c.rest || Math.hypot(c.x - e.clientX, c.y - e.clientY) > 70) continue
      const s = this.spot(c, { x: e.clientX, y: e.clientY })
      if (!s) continue
      c.rest = s
      c.co = this.move(c, s, { speed: 0.8 })
      this.kick()
    }
  }

  // A new window size finishes the build; the keepers find their places again, at once.
  private onResize = () => {
    if (this.size()) this.finish()
    for (const p of this.pieces) p.r = p.el.getBoundingClientRect()
    for (const c of this.cursors) {
      if (!c.rest || c.co) continue
      c.rest = null
      const s = this.spot(c)
      if (s) {
        c.x = s.x
        c.y = s.y
        c.rest = s
      } else c.x = -1e4
    }
    this.cursors = this.cursors.filter((c) => c.x > -9e3 || c.co)
    this.redraw()
    this.prebuild()
  }

  private onVisible = () => {
    if (document.visibilityState !== 'visible') return
    this.finish()
    this.kick()
  }

  // ---------- drawing ----------

  // True when the window or its pixel ratio changed.
  private size() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    if (this.W === innerWidth && this.H === innerHeight && this.dpr === dpr) return false
    this.dpr = dpr
    this.W = innerWidth
    this.H = innerHeight
    this.cv.width = Math.round(this.W * dpr)
    this.cv.height = Math.round(this.H * dpr)
    this.looks.clear()
    return true
  }

  private redraw() {
    if (this.looping || this.dead) return
    this.draw()
  }

  // Each agent's logo, decoded once and up front; when one comes in, the pills that carry it are drawn again.
  private logo(a: Agent): HTMLImageElement {
    let img = this.logos.get(a.logo)
    if (img) return img
    const im = (img = new Image())
    im.src = a.logo
    this.logos.set(a.logo, im)
    im.decode().then(() => {
      if (this.dead) return
      for (const x of AGENTS) {
        const l = x.logo === a.logo ? this.looks.get(x.name) : undefined
        if (l) l.pill = pillSprite(x, im, this.dpr, this.z)
      }
      this.redraw()
    }, () => {})
    return im
  }

  private look(a: Agent): Look {
    let l = this.looks.get(a.name)
    if (l) return l
    const img = this.logo(a)
    const shapes = {} as Record<Shape, Sprite>
    for (const s of SHAPES) shapes[s] = shapeSprite(s, a.hue, this.dpr, this.z)
    l = { shapes, pill: pillSprite(a, img.complete && img.naturalWidth ? img : null, this.dpr, this.z) }
    this.looks.set(a.name, l)
    return l
  }

  // Every agent's sprites, made between frames (one agent an idle moment), so a switch's frames never make one.
  private prebuild() {
    if (this.idling || this.dead) return
    const ric = (window as unknown as { requestIdleCallback?: (f: () => void, o: { timeout: number }) => number }).requestIdleCallback
    this.idling = true
    const one = () => {
      this.idling = false
      const a = AGENTS.find((x) => !this.looks.has(x.name))
      if (!a || this.dead) return
      this.look(a)
      this.prebuild()
    }
    if (ric) ric(one, { timeout: 1500 })
    else setTimeout(one, 60)
  }

  private inside(c: Cur) {
    return c.x >= 0 && c.y >= 0 && c.x <= this.W && c.y <= this.H
  }

  // A box over words already shown (a typed piece, a reading, the builder's text), other than the piece itself and
  // what holds it; of the piece itself, over a line already typed but line i.
  private covers(b: Box, own: Piece | undefined, i = -1) {
    for (const q of this.pieces) {
      if (q === own || q.state === 0 || !WORDS.has(q.kind) || (own && q.el.contains(own.el))) continue
      if (meets(b, boxR(q.r))) return true
    }
    const R = own?.lines
    if (R) {
      for (let j = 0; j < R.length; j++) {
        const n = own!.typed[j]
        if (j !== i && n && b.x0 < R[j].edges[n - 1] && R[j].x0 < b.x1 && b.y0 < R[j].y1 && R[j].y0 < b.y1) return true
      }
    }
    return false
  }

  // Stands still: typing, or no faster than 40 px/s for 150 ms (a click or a pen lift is not a stop).
  private still(c: Cur) {
    return c.flip || this.t - c.mt > 0.15
  }

  // The pill's places beside a tip: under it to the right (its usual place), under it to the left, over it to the
  // right, over it to the left.
  private off(c: Cur, k: string): Pt {
    const { w, h } = this.look(c.a).pill
    const z = this.z
    const x = k[0] === 'l' ? -11 * z - w : 11 * z
    return { x, y: k[1] === 'a' ? -6 * z - h : 16 * z }
  }

  // The pill riding in or out beside its tip, on its side, unclamped.
  private pillBy(c: Cur): Box {
    const { w, h } = this.look(c.a).pill
    const o = this.off(c, c.side < 0 ? 'l' : 'r')
    return { x0: c.x + o.x, y0: c.y + o.y, x1: c.x + o.x + w, y1: c.y + o.y + h }
  }

  // What an act's agent keeps its pill and its hold off: the act's words, its badge, the pills of the others that
  // stand still, and each keeper at rest whole, arrow and pill (the loop may stop before a keeper that just parked
  // counts as still).
  private block(c: Cur, act: Act, at: Box): Box[] {
    const out = [...act.K, at]
    for (const x of this.cursors) {
      if (x === c) continue
      const resting = !x.co && !!x.rest
      if (x.pq && (resting || this.still(x))) out.push({ x0: x.pq.x, y0: x.pq.y, x1: x.pq.x + x.pq.w, y1: x.pq.y + x.pq.h })
      if (resting) out.push(this.foot(x, x.rest!))
    }
    return out
  }

  // Where the pill goes, as a place (k) and its offset from the tip. An act holds its own place. Typing: beside the
  // line, to its left; else just above it, where the i-beam stands; else under it to the left; never over words. Else
  // its usual place, or under the tip to the left near the right edge; a pill that stands still takes the first of
  // the four places that keeps off the still pills and badges drawn before it this frame (and off words), and under
  // the badge of the box it drags when that would cover it. Moving, it keeps its side (no swing on the way).
  private pillPlace(c: Cur): { k: string; o: Pt } {
    if (c.pin) return { k: c.pin, o: this.off(c, c.pin) }
    const { w, h } = this.look(c.a).pill
    const z = this.z
    const still = this.still(c)
    const box = (o: Pt): Box => ({ x0: c.x + o.x, y0: c.y + o.y, x1: c.x + o.x + w, y1: c.y + o.y + h })
    const words = (b: Box) => (c.act ? c.act.K.some((q) => meets(b, q)) : this.covers(b, c.task?.p, c.task?.i ?? -1))
    const clear = (b: Box) => {
      for (const q of this.taken) if (q.still && meets(b, q.b)) return false
      return true
    }
    if (c.flip && (c.shape === 'ibeam' || !c.work)) {
      const y0 = c.caret?.y0 ?? c.y - 10 * z
      const y1 = c.caret?.y1 ?? c.y + 10 * z
      const tries: [string, Pt][] = [
        ['tl', { x: -9 * z - w, y: -h / 2 }],
        ['ta', { x: -4 * z, y: y0 - c.y - h - 3 * z }],
        ['tb', { x: -9 * z - w, y: y1 - c.y + 3 * z }],
      ]
      for (const [k, o] of tries) {
        const b = box(o)
        if (within(b, this.W, this.H) && !words(b) && clear(b)) return { k, o }
      }
      const [k, o] = within(box(tries[0][1]), this.W, this.H) ? tries[0] : tries[1]
      return { k, o }
    }
    const keys = still ? ['r', 'l', 'ra', 'la'] : c.pk[0] === 'l' ? ['l', 'r'] : ['r', 'l']
    const bb = c.sel?.bb
    let first: { k: string; o: Pt } | null = null
    for (const k of keys) {
      let o = this.off(c, k)
      let b = box(o)
      let kk = k
      if (bb && meets(b, bb)) {
        o = { x: o.x, y: bb.y1 - c.y + 3 * z }
        b = box(o)
        kk = k + '_'
      }
      if (!within(b, this.W, this.H)) continue
      first ??= { k: kk, o }
      if (!still || (clear(b) && (k === 'r' || !words(b)))) return { k: kk, o }
    }
    return first ?? { k: 'r', o: this.off(c, 'r') }
  }

  // The pill as drawn: a new place is eased to over 180 ms (smooth, from where it is), so it never hops; whole on
  // screen, but riding in or out with its arrow; at a tend's anchor, it stands there while the arrow drags; whole px.
  // Null when it is off the window.
  private pill(c: Cur): { x: number; y: number; w: number; h: number } | null {
    const { w, h } = this.look(c.a).pill
    const ride = c.inbound || c.kind === 'leave'
    const a = c.anchor && Math.hypot(c.x - c.anchor.at.x, c.y - c.anchor.at.y) < 60 ? c.anchor.p : null
    const { k, o } = ride ? { k: c.side < 0 ? 'l' : 'r', o: this.off(c, c.side < 0 ? 'l' : 'r') }
      : a ? { k: `@${a.x},${a.y}`, o: { x: a.x - c.x, y: a.y - c.y } } : this.pillPlace(c)
    const po = c.po
    if (k !== c.pk) {
      c.pf = po && this.t - c.pt <= 0.1 ? { x: po.x, y: po.y } : null
      c.pk = k
      c.pt0 = this.t
    }
    const u = c.pf ? smooth((this.t - c.pt0) / 0.18) : 1
    if (u >= 1) c.pf = null
    const ox = c.pf ? c.pf.x + (o.x - c.pf.x) * u : o.x
    const oy = c.pf ? c.pf.y + (o.y - c.pf.y) * u : o.y
    if (po) {
      po.x = ox
      po.y = oy
    } else c.po = { x: ox, y: oy }
    c.pt = this.t
    let x = c.x + ox
    let y = c.y + oy
    if (!ride) {
      x = Math.max(4, Math.min(this.W - w - 4, x))
      y = Math.max(4, Math.min(this.H - h - 4, y))
    }
    if (x >= this.W || x + w <= 0 || y >= this.H || y + h <= 0) return null
    const r = this.dpr
    return { x: Math.round(x * r) / r, y: Math.round(y * r) / r, w, h }
  }

  private draw() {
    const g = this.g
    const k = this.dpr
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.clearRect(0, 0, this.cv.width, this.cv.height)
    g.setTransform(k, 0, 0, k, 0, 0)
    const taken = this.taken
    taken.length = 0
    const sels: Sel[] = []
    for (const p of this.pieces) if (p.sel && p.state > 0) sels.push(p.sel)
    if (this.clearing) for (const p of this.clearing.pieces) if (p.sel) sels.push(p.sel)
    for (const c of this.cursors) if (c.sel) sels.push(c.sel)
    for (const s of sels) {
      s.bb = undefined
      if (s.a <= 0) continue
      g.globalAlpha = s.a
      const x1 = s.live ? s.live.x : s.x1
      const y1 = s.live ? s.live.y : s.y1
      selection(g, s.x0, s.y0, x1, y1, s.hue, k, s.fill, s.handles)
      if (s.label === undefined) continue
      const dx = Math.abs(x1 - s.x0)
      const dy = Math.abs(y1 - s.y0)
      if (s.at) {
        // an act's badge, at its place, once the box has most of its height
        if (s.fb && dy < 0.6 * (s.fb.y1 - s.fb.y0)) continue
        s.bb = badge(g, typeof s.label === 'function' ? s.label() : s.label, s.at.x0, s.at.y0, s.hue, this.W, this.z, true)
      } else {
        // under the box, once it is 8 px out both ways (no '0 × 0')
        if (Math.min(dx, dy) < 8) continue
        const text = (typeof s.label === 'function' ? s.label() : s.label) || `${Math.round(dx / (s.k ?? 1))} × ${Math.round(dy / (s.k ?? 1))}`
        s.bb = badge(g, text, (s.x0 + x1) / 2, Math.max(s.y0, y1) + 6, s.hue, this.W, this.z)
      }
      taken.push({ b: s.bb, still: !s.live })
    }
    const m = this.clearing?.sel
    if (m && m.a > 0) {
      g.globalAlpha = m.a
      marquee(g, m.x0, m.y0, m.live ? m.live.x : m.x1, m.live ? m.live.y : m.y1, m.hue, k, this.t)
    }
    g.globalAlpha = 1
    for (const c of this.cursors) if (c.caret) caret(g, c.caret.x, c.caret.y0, c.caret.y1, c.a.hue, k)
    this.rings = this.rings.filter((r) => this.t - r.t < 0.26)
    for (const r of this.rings) ring(g, r.x, r.y, (this.t - r.t) / 0.26, r.hue)
    for (const c of this.cursors) {
      c.pq = null
      if (c.x < -300 || c.x > this.W + 300) continue
      const l = this.look(c.a)
      const sp = l.shapes[c.shape]
      // a click: the cursor dips to 0.86 at its tip and springs back over 160 ms
      const tc = this.t - c.click
      const e = c.click < 0 || tc > 0.2 ? 0 : tc < 0.04 ? Math.sin(((tc / 0.04) * Math.PI) / 2) : (1 - (tc - 0.04) / 0.16) * Math.cos(((tc - 0.04) / 0.16) * Math.PI * 1.25)
      const s = 1 - 0.14 * e
      g.drawImage(sp.img, c.x - sp.ox * s, c.y - sp.oy * s, sp.w * s, sp.h * s)
      // the pill, drawn while it meets the window (it fades in from when it first does)
      const q = this.pill(c)
      if (!q) continue
      c.pq = q
      const fade = c.seen < 0 ? 1 : Math.min(1, (this.t - c.seen) / 0.12)
      g.globalAlpha = fade
      g.drawImage(l.pill.img, q.x, q.y, q.w, q.h)
      g.fillStyle = c.a.hue
      g.globalAlpha = fade * (c.work ? 0.4 + 0.3 * (1 + Math.sin(this.t * Math.PI * 3.2)) : 0.35)
      g.beginPath()
      g.arc(q.x + l.pill.dotX, q.y + q.h / 2, 2 * this.z, 0, Math.PI * 2)
      g.fill()
      g.globalAlpha = 1
      taken.push({ b: { x0: q.x, y0: q.y, x1: q.x + q.w, y1: q.y + q.h }, still: this.still(c) })
    }
  }

  private bail(e: unknown) {
    console.warn('swarm stopped', e)
    this.destroy()
  }

  // ---------- freeze (?open=<ms>) ----------

  private async runFrozen(ms: number) {
    this.frozen = true
    const cap = (p: Promise<unknown>, t: number) => Promise.race([p, new Promise((r) => setTimeout(r, t))])
    await cap(document.fonts?.ready ?? Promise.resolve(), 1000)
    const w = this.waiting
    while (w && this.waiting === w && !this.dead && performance.now() < w.until && !w.plan.wait!()) await new Promise((r) => setTimeout(r, 50))
    if (w && this.waiting === w) this.loadStage(w.plan)
    const until = performance.now() + 1500
    while (!this.dead && performance.now() < until && this.tasks.some((k) => k.p.s.gate && !k.p.s.gate())) {
      await new Promise((r) => setTimeout(r, 50))
    }
    if (this.dead) return
    try {
      for (let i = Math.round(ms / (1000 / 60)); i > 0; i--) this.step(1 / 60)
      this.draw()
    } catch (e) {
      this.bail(e)
      return
    }
    if (this.b1) this.b1.b1.freeze((this.t - this.b1.at) * 1000)
  }
}
