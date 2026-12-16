// The opening, B1 on the home: one real request becomes a tool when a visit starts on chapter 01.
// The DOM always holds the END state (the plate lit in the newest slot); the opening is a set of Web Animations with
// fill 'backwards' that play from the start state to it. They are made at mount, held at their first frame, and all
// start together when argyro clicks into the box (the swarm calls start()), so one clock drives typing, press, slide,
// switch-on, stroke, bead and reading.
//   play    start(): from argyro's click. Any pointerdown, wheel, touchstart or keydown plays the rest at >= 5x,
//           done in 150 ms (hurry()); a visit that is finished before the click shows the end state (skip()).
//   freeze  ?open=<ms>: the swarm steps to <ms> and calls freeze(ms since the click).
//   static  prefers-reduced-motion: no opening, the end state at once.
// Transform and opacity only.

import { useLayoutEffect, useRef, type RefObject } from 'react'
import type { B1 } from '../swarm/engine.ts'

export const EASE_OUT = 'cubic-bezier(0.2, 0.8, 0.2, 1)'
export const EASE_IN_OUT = 'cubic-bezier(0.65, 0, 0.35, 1)'
export const EASE_IN = 'cubic-bezier(0.4, 0, 1, 1)'

// Storyboard times in ms after argyro's click. type: typing starts; ms: per character; press: the send key; slide:
// the waiting slab rises off the plane (slideU along it, LIFT_U toward the viewer) and lands back over slideDur; on:
// the plate switches on, as it lands.
export interface Timing { type: number; ms: number; press: number; slide: number; slideDur: number; slideU: number; on: number }
export function b1Timing(phone: boolean, length: number): Timing {
  const type = 40
  const ms = phone ? 12 : 13
  const press = type + length * ms + 120
  const slideDur = phone ? 420 : 440
  return { type, ms, press, slide: press + 20, slideDur, slideU: phone ? -6 : -10, on: press + 20 + slideDur }
}
export const LIFT_U = 40 // a plate landing in a slot starts this far above the plane
// Switch-on steps, from the moment the lit face starts (also used when the builder lights a plate).
export const ON = { face: 0, faceDur: 220, stroke: 100, strokeDur: 400, bead: 450, beadDur: 180, read: 500, readDur: 200 }

export type OpeningMode = 'play' | 'freeze' | 'static'

export const reducedMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches

export function openingMode(): { mode: OpeningMode; at: number } {
  if (reducedMotion()) return { mode: 'static', at: 0 }
  const raw = new URLSearchParams(location.search).get('open')
  const at = raw === null ? NaN : Number(raw)
  return Number.isFinite(at) && at >= 0 ? { mode: 'freeze', at } : { mode: 'play', at: 0 }
}

// The slot transform, shared by the field and the opening so start and end frames line up exactly.
// (x, y) is the slot's top-left in plane px, z lifts it off the plane, lift tilts it toward the viewer.
export const slotTransform = (x: number, y: number, z = 0, lift = 0, sx = 1, sy = 1) =>
  `translate3d(${x}px, ${y}px, ${z}px) rotateX(${lift}deg) scale(${sx}, ${sy})`

// Seeded jitter (mulberry32) so every visit and every contact sheet types the same way.
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// When each character lands (ms on the opening clock), ending exactly at length x msPerChar after the start.
export function typingTimes(length: number, from: number, msPerChar: number): number[] {
  const r = rng(11)
  const steps = Array.from({ length }, () => 0.55 + 0.9 * r())
  const total = steps.reduce((a, b) => a + b, 0)
  const span = length * msPerChar
  let acc = 0
  return steps.map((s) => from + ((acc += s) / total) * span)
}

export const charsAt = (times: number[], ms: number) => {
  let n = 0
  while (n < times.length && times[n] <= ms) n++
  return n
}

// The parts of one plate slot the animations move (classes from Plate.tsx).
export function plateParts(slot: HTMLElement) {
  const one = (s: string) => slot.querySelector<HTMLElement>(s)
  return {
    body: [...slot.querySelectorAll<HTMLElement>('.hero-body')], // face, edges, shadow: the plate itself
    lit: [...slot.querySelectorAll<HTMLElement>('.hero-lit')], // lit face, lit edges, floor spill
    ink: one('.hero-ink'),
    inkIn: one('.hero-ink-in'),
    bead: one('.hero-bead'),
    nums: one('.hero-pl-nums'),
  }
}

type Anim = Add
const animate: Anim = (el, kf, o) => el.animate(kf, { fill: 'backwards', ...o })

// The switch-on: lit glass, then the first stroke drawn left to right (transform-only clip), the bead, the reading.
// `at` is when the lit face starts. withBead: line and step readouts end in a bead.
export function switchOn(slot: HTMLElement, at: number, withBead: boolean, a: Anim = animate): Animation[] {
  const p = plateParts(slot)
  const out: Animation[] = []
  for (const el of p.lit) out.push(a(el, { opacity: [0, 1] }, { delay: at + ON.face, duration: ON.faceDur, easing: 'linear' }))
  if (p.ink && p.inkIn) {
    const o = { delay: at + ON.stroke, duration: ON.strokeDur, easing: EASE_IN_OUT }
    // 4 px past the edge, so not even the stroke's round cap shows before it is drawn.
    out.push(a(p.ink, { transform: ['translateX(calc(-100% - 4px))', 'translateX(0)'] }, o))
    out.push(a(p.inkIn, { transform: ['translateX(calc(100% + 4px))', 'translateX(0)'] }, o))
  }
  if (withBead && p.bead) out.push(popBead(slot, at + ON.bead, a))
  if (p.nums) {
    out.push(a(p.nums, [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }],
      { delay: at + ON.read, duration: ON.readDur, easing: EASE_OUT }))
  }
  return out
}

// The bead pops in, holds while the opening ends, then hands over to the bead the readout draws at the same point.
export function popBead(slot: HTMLElement, delay: number, a: Anim = animate): Animation {
  const d = ON.beadDur + 520
  return a(plateParts(slot).bead!, [
    { opacity: 0, transform: 'scale(0.4)' },
    { opacity: 1, transform: 'scale(1)', offset: ON.beadDur / d, easing: 'linear' },
    { opacity: 1, transform: 'scale(1)', offset: (ON.beadDur + 220) / d, easing: EASE_IN },
    { opacity: 0, transform: 'scale(1)' },
  ], { delay, duration: d, easing: EASE_OUT })
}

// Put the DOM bead on the lit readout's last point, where its line ends (the canvas's data-trace, written as it drew).
// Falls back to the right edge, centred.
export function placeBead(slot: HTMLElement) {
  const { ink, bead } = plateParts(slot)
  if (!ink || !bead) return
  const last = ink.querySelector('canvas')?.dataset.trace?.split(' ').at(-1)?.split(',').map(Number)
  const ok = last?.length === 2 && last.every(Number.isFinite)
  const x = ok ? last[0] * ink.offsetWidth : ink.offsetWidth - 4
  const y = ok ? last[1] * ink.offsetHeight : ink.offsetHeight / 2
  bead.style.left = x + 'px'
  bead.style.top = y + 'px'
}

// More animations on the opening's clock (the home's focus ring, wake wave and sheen): `at` holds the storyboard and
// when each beat lands.
export type Add = (el: Element, kf: Keyframe[] | PropertyIndexedKeyframes, o: KeyframeAnimationOptions) => Animation
export type Extra = (add: Add, at: { T: Timing; times: number[]; press: number; end: number }) => void

interface OpeningOpts {
  T: Timing
  extra?: Extra
  sentence: string
  hasData: () => boolean
}

class Opening implements B1 {
  readonly input: HTMLInputElement
  readonly send: HTMLElement
  readonly T: B1['T']
  private anims: Animation[] = []
  private late: Animation[] = [] // the steps that need the featured reading (stroke, bead, reading)
  private times: number[]
  private typed = -1
  private raf = 0
  private state: 'wait' | 'run' | 'frozen' | 'done' = 'wait'
  private ended = false
  private userTyped = false
  private held = 0 // performance.now() when the data gate started holding; 0 = not holding
  private beadPlaced = false
  private timer = 0
  private freezeHold: (() => void) | null = null
  private readonly caret: HTMLElement
  private readonly slot: HTMLElement
  private readonly root: HTMLElement
  private readonly opts: OpeningOpts
  private readonly t: Timing
  private readonly clock: Animation

  constructor(root: HTMLElement, input: HTMLInputElement, caret: HTMLElement, send: HTMLElement, slot: HTMLElement, opts: OpeningOpts) {
    this.root = root
    this.opts = opts
    this.input = input
    this.send = send
    this.caret = caret
    this.slot = slot
    const T = (this.t = opts.T)
    this.times = typingTimes(opts.sentence.length, T.type, T.ms)
    const typedAt = this.times.at(-1) ?? T.type
    const end = T.on + ON.read + ON.readDur
    const press = Math.max(T.press, typedAt + 10)
    this.T = { typed: typedAt, press, land: T.slide + T.slideDur, lit: T.on + ON.faceDur }
    const add = (el: Element, kf: Keyframe[] | PropertyIndexedKeyframes, o: KeyframeAnimationOptions) => {
      const anim = el.animate(kf, { fill: 'backwards', ...o })
      this.anims.push(anim)
      return anim
    }

    // The caret: shown while typing, gone at the press. Its animation is also the clock the typing reads.
    const f = (ms: number) => Math.min(1, ms / end)
    this.clock = add(caret, [
      { opacity: 0, offset: 0 },
      { opacity: 0, offset: f(T.type) },
      { opacity: 1, offset: f(T.type) },
      { opacity: 1, offset: f(press + 60) },
      { opacity: 0, offset: f(press + 60) },
      { opacity: 0, offset: 1 },
    ], { duration: end, fill: 'both' })

    add(send, [{ transform: 'scale(1)' }, { transform: 'scale(0.96)' }, { transform: 'scale(1)' }],
      { delay: press, duration: 120, easing: EASE_OUT })

    // The featured plate waits in the newest slot, a dark standby slab. At the press it rises off the plane and lands
    // back, then switches on.
    const x = Number(slot.dataset.x)
    const y = Number(slot.dataset.y)
    const lift = Number(slot.dataset.lift)
    const rest = slotTransform(x, y, 0, lift)
    add(slot, [
      { transform: rest, easing: EASE_OUT },
      { transform: slotTransform(x, y + T.slideU, LIFT_U, lift), offset: 0.4, easing: EASE_IN_OUT },
      { transform: rest },
    ], { delay: T.slide, duration: T.slideDur })

    // Switch-on, stroke, bead, reading. Until then the slab is standby glass: no time on it either.
    const withBead = slot.dataset.bead === '1'
    this.late = switchOn(slot, T.on, withBead, add).filter((a) => numberOf(a.effect?.getTiming().delay) >= T.on + ON.stroke)
    const time = slot.querySelector('.hero-pl-time')
    if (time) this.late.push(add(time, { opacity: [0, 1] }, { delay: T.on + ON.read, duration: ON.readDur, easing: EASE_OUT }))
    // The slab carries no name until it lights: the question makes the tool, the tool is not there before it.
    const name = slot.querySelector('.hero-pl-name')
    if (name) add(name, { opacity: [0, 1] }, { delay: T.on + ON.face, duration: ON.faceDur, easing: 'linear' })
    opts.extra?.(add, { T, times: this.times, press, end })

    // Held at the first frame until argyro clicks: the box empty, the slab standby, the field dim.
    for (const a of this.anims) a.pause()
    input.value = ''
  }

  // argyro's click: one clock, every animation from the same timeline time.
  start() {
    if (this.state !== 'wait') return
    this.state = 'run'
    const t0 = document.timeline.currentTime
    for (const a of this.anims) a.startTime = t0
    for (const ev of ['pointerdown', 'wheel', 'touchstart', 'keydown'] as const) addEventListener(ev, this.end, { capture: true, passive: true })
    this.raf = requestAnimationFrame(this.tick)
  }

  // The visit was finished before the click: the end state, the sentence asked.
  skip() {
    if (this.state !== 'wait') return
    this.cancel()
    this.input.value = this.opts.sentence
  }

  hurry() {
    if (this.state === 'run') this.end()
  }

  private type(n: number) {
    if (this.userTyped || n === this.typed) return
    this.typed = n
    const { input, caret } = this
    input.value = this.opts.sentence.slice(0, n)
    input.scrollLeft = input.scrollWidth
    // The caret follows the text: measured with the input's own font, clamped to the visible box.
    const cs = getComputedStyle(input)
    const ctx = measure()
    ctx.font = cs.font
    const pad = parseFloat(cs.paddingLeft)
    const room = input.clientWidth - pad - parseFloat(cs.paddingRight)
    caret.style.transform = `translateX(${input.offsetLeft + pad + Math.min(room, ctx.measureText(input.value).width) + 1}px)`
  }

  private tick = () => {
    const ms = numberOf(this.clock.currentTime)
    if (!this.ended) this.type(charsAt(this.times, ms))
    const T = this.t
    // Data gate: hold before the stroke until the featured reading is in; give up after 3 s.
    if (!this.held && ms >= T.on + ON.stroke - 20 && !this.opts.hasData() && this.late.some((a) => a.playState === 'running')) {
      this.held = performance.now()
      for (const a of this.late) a.pause()
    }
    if (this.held) {
      if (this.opts.hasData()) this.release(false)
      else if (performance.now() - this.held > 3000) this.release(true)
    }
    if (!this.beadPlaced && ms >= T.on + ON.bead - 40 && !this.held) {
      this.beadPlaced = true
      placeBead(this.slot)
    }
    if (this.anims.every((a) => a.playState === 'finished' || a.playState === 'idle')) return this.finish()
    this.raf = requestAnimationFrame(this.tick)
  }

  private release(giveUp: boolean) {
    this.held = 0
    for (const a of this.late) {
      // Without data there is no first stroke to draw: drop the stroke and the bead, finish the rest.
      const el = (a.effect as KeyframeEffect | null)?.target as HTMLElement | null
      if (giveUp && el && (el.classList.contains('hero-ink') || el.classList.contains('hero-ink-in') || el.classList.contains('hero-bead'))) a.cancel()
      else a.play()
    }
  }

  // Any input: the rest plays at 5x or faster, so it is over within 150 ms; typing completes at once.
  // A key typed into the input replaces the typed sentence with the visitor's own text.
  private end = (e?: Event) => {
    if (this.ended || this.state !== 'run') return
    this.ended = true
    if (e?.type === 'keydown' && e.target === this.input) {
      const k = (e as KeyboardEvent).key
      if (k.length === 1 || k === 'Backspace') {
        this.type(0)
        this.userTyped = true
      }
    }
    this.type(this.opts.sentence.length)
    if (this.held) this.release(!this.opts.hasData())
    // The longest remaining animation sets the rate (the bead's hand-over to the canvas outlasts the clock).
    const left = Math.max(0, ...this.anims.map((a) => numberOf(a.effect?.getComputedTiming().endTime) - numberOf(a.currentTime)))
    const rate = Math.max(5, left / 130)
    for (const a of this.anims) if (a.playState !== 'finished') a.updatePlaybackRate(rate)
  }

  // ?open=<ms>: every animation held at <ms> after the click, the sentence typed that far.
  freeze(at: number) {
    this.state = 'frozen'
    this.type(charsAt(this.times, at))
    const hold = () => {
      for (const a of document.getAnimations()) {
        if (a.playState === 'paused') continue
        a.pause()
        a.currentTime = at
      }
    }
    for (const a of this.anims) {
      a.pause()
      a.currentTime = at
    }
    hold()
    // Plates switch on as their data arrives (CSS transitions): hold those at the same moment too.
    this.root.addEventListener('transitionrun', hold)
    this.freezeHold = hold
    // The readout redraws as live data arrives: keep the bead on its line end.
    placeBead(this.slot)
    this.timer = window.setInterval(() => placeBead(this.slot), 250)
    window.setTimeout(() => clearInterval(this.timer), 8000)
  }

  private finish() {
    if (this.state === 'done') return
    this.dispose()
    // Typing kept the caret end in view; at rest the sentence reads from its start.
    if (!this.userTyped && document.activeElement !== this.input) this.input.scrollLeft = 0
  }

  private dispose() {
    this.state = 'done'
    cancelAnimationFrame(this.raf)
    clearInterval(this.timer)
    for (const ev of ['pointerdown', 'wheel', 'touchstart', 'keydown'] as const) removeEventListener(ev, this.end, { capture: true })
    if (this.freezeHold) this.root.removeEventListener('transitionrun', this.freezeHold)
  }

  cancel() {
    this.dispose()
    for (const a of this.anims) a.cancel()
  }
}

const numberOf = (v: CSSNumberish | null | undefined) => (typeof v === 'number' ? v : 0)

let measureCtx: CanvasRenderingContext2D | null = null
const measure = () => (measureCtx ??= document.createElement('canvas').getContext('2d')!)

// Makes the opening once per mount of the home's chapter 01, held at its first frame, and hands it to the swarm
// through `b1`. Elements are found by data-open attributes inside root (input, caret, send) and [data-newest] (the
// slot). extra: the home's focus ring, wake wave and sheen, on the same clock.
export function useOpening(root: RefObject<HTMLElement | null>,
  opts: { phone: boolean; sentence: string; hasData: boolean; b1: { current: B1 | null }; extra?: Extra }) {
  const live = useRef(opts)
  live.current = opts
  useLayoutEffect(() => {
    const el = root.current
    const { sentence, phone, b1, extra } = live.current
    const q = <T extends HTMLElement>(s: string) => el?.querySelector<T>(s) ?? null
    const input = q<HTMLInputElement>('[data-open="input"]')
    const caret = q('[data-open="caret"]')
    const send = q('[data-open="send"]')
    const slot = q('[data-newest]')
    if (reducedMotion() || !el || !input || !caret || !send || !slot || !sentence) return
    const o = new Opening(el, input, caret, send, slot, {
      T: b1Timing(phone, sentence.length),
      extra,
      sentence,
      hasData: () => live.current.hasData,
    })
    b1.current = o
    return () => {
      o.cancel()
      if (b1.current === o) b1.current = null
    }
    // Once per mount: the opening is the page opening, not a reaction to later renders.
  }, [root])
}
