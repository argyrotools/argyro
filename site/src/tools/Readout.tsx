import { memo, useEffect, useRef } from 'react'
import type { Reading, ReadoutProps } from '../contracts.ts'
import { fmtUtc } from '../ui/format.ts'
import { mix } from './mix.ts'

// Draws one reading as its readout kind on a 2D canvas, for every variant:
//   plate, lit   the hero field (lit = the switched-on plate: ink in --lit-ink, a white bead); sharper backing store
//   thumb, card  shelf rows and cards
//   full         the tool page: axes, labels, and green / red where it is money
// Kinds and the Reading field each one reads:
//   line, step  series (oldest first), a zero line when reading.zero, a bead on the last point
//   ring        ring.value / ring.max from 12 o'clock with a bead at its end; ring.second as a thinner inner ring (full only)
//   bars        bars, diverging from the middle when any value is negative
//   stack       stack, one 100% bar
//   band        band (left vs right); full also draws series as the left side's share in percent over time
//   table       a tape of reading.bars (oldest left): buys up, sells down
// Standby (no reading) draws nothing. Redraws when the reading changes, at most 2 Hz (4 Hz lit and full), and only
// while the canvas is near the viewport. Between two readings the chart glides (mix): the first reading fades in.

type Variant = ReadoutProps['variant']
const EVERY_MS: Record<Variant, number> = { plate: 500, thumb: 500, card: 500, lit: 250, full: 250 }
const GLIDE_MS: Record<Variant, number> = { plate: 360, thumb: 360, card: 360, lit: 220, full: 220 }
const still = matchMedia('(prefers-reduced-motion: reduce)')

// Stack segments, first to last; the full view's legend uses the same steps.
export const STACK_ALPHA = [1, 0.6, 0.36, 0.18]

// One observer for every readout on the page.
const watched = new WeakMap<Element, (near: boolean) => void>()
let io: IntersectionObserver | undefined
function watch(el: Element, fn: (near: boolean) => void) {
  io ??= new IntersectionObserver((list) => list.forEach((e) => watched.get(e.target)?.(e.isIntersecting)), { rootMargin: '200px' })
  watched.set(el, fn)
  io.observe(el)
  return () => {
    io?.unobserve(el)
    watched.delete(el)
  }
}

type Colour = 'magenta' | 'light' | 'lit' | 'up' | 'down' | 'text2' | 'text3'
let tokens: Record<Colour, string> | undefined
function palette() {
  if (!tokens) {
    const s = getComputedStyle(document.documentElement)
    const v = (name: string, fallback: string) => s.getPropertyValue(name).trim() || fallback
    tokens = {
      magenta: v('--magenta', '#e52bf5'), light: v('--magenta-light', '#f25bfa'), lit: v('--lit-ink', '#fce4fe'),
      up: v('--up', '#34d27b'), down: v('--down', '#ff5a5f'), text2: v('--text-2', '#b9b3b8'), text3: v('--text-3', '#8a8489'),
    }
  }
  return tokens
}

interface Pen {
  g: CanvasRenderingContext2D
  w: number
  h: number
  a: number // base alpha (far plates draw dimmer)
  ink: string
  bead: string
  up: string // money colours in the full view, ink elsewhere
  down: string
  full: boolean
  lit: boolean
  lw: number
}

const FONT = '500 12px "TASA Orbiter", ui-sans-serif, system-ui, sans-serif'
const MINUS = '−'

// Axis labels: 13700 -> '13.7k'.
function compact(n: number) {
  const a = Math.abs(n)
  const body = a >= 1e9 ? (a / 1e9).toFixed(1) + 'B' : a >= 1e6 ? (a / 1e6).toFixed(1) + 'M' : a >= 1e4 ? (a / 1e3).toFixed(0) + 'k'
    : a >= 1e3 ? (a / 1e3).toFixed(1) + 'k' : a >= 10 ? a.toFixed(0) : a >= 1 ? a.toFixed(1) : a.toPrecision(2)
  return (n < 0 && body !== '0' ? MINUS : '') + body.replace(/\.0(?=[kMB]?$)/, '')
}

function text(p: Pen, s: string, x: number, y: number, align: CanvasTextAlign, color: string) {
  const { g } = p
  g.font = FONT
  g.textAlign = align
  g.textBaseline = 'middle'
  g.fillStyle = color
  g.fillText(s, x, y)
}

function dash(p: Pen, x0: number, y0: number, x1: number, y1: number, alpha: number) {
  const { g } = p
  g.save()
  g.globalAlpha = p.a * alpha
  g.strokeStyle = p.full ? palette().text3 : p.ink
  g.lineWidth = 1
  g.setLineDash([3, 3])
  g.beginPath()
  g.moveTo(x0, y0)
  g.lineTo(x1, y1)
  g.stroke()
  g.restore()
}

function bar(p: Pen, x: number, y: number, w: number, h: number, color: string, alpha = 1) {
  if (w <= 0 || h <= 0) return
  const { g } = p
  g.globalAlpha = p.a * alpha
  g.fillStyle = color
  g.beginPath()
  g.roundRect(x, y, w, h, Math.min(2, w / 2, h / 2))
  g.fill()
  g.globalAlpha = p.a
}

// line and step: x by time, y by value, a fill fading down from the line and a bead on the last point. `ref` adds a
// dashed reference level (the band's 50%).
function line(p: Pen, r: Reading, step: boolean, box = { x: 0, y: 0, w: p.w, h: p.h }, ref?: number) {
  const s = r.series
  if (!s?.length) return
  const pts = s.length > 1 ? s : [{ t: s[0].t - 1, v: s[0].v }, s[0]]
  const { g } = p
  const small = box.h < 40
  const pad = p.full ? { l: 0, r: 52, t: 10, b: 26 } : { l: 1, r: small ? 4 : 6, t: small ? 4 : 6, b: 3 }
  let lo = Infinity
  let hi = -Infinity
  for (const q of pts) {
    lo = Math.min(lo, q.v)
    hi = Math.max(hi, q.v)
  }
  const level = r.zero ? 0 : ref
  if (level !== undefined) {
    lo = Math.min(lo, level)
    hi = Math.max(hi, level)
  }
  if (ref !== undefined) {
    // the band's share: 50% stays in the middle with at least 10 points either side, so a share that barely moves
    // (pool depth is close to even) reads as balanced instead of filling the box
    const d = Math.max(hi - ref, ref - lo, 10)
    lo = ref - d
    hi = ref + d
  }
  if (hi - lo < 1e-12) {
    const d = Math.abs(hi) * 0.05 || 1
    lo -= d
    hi += d
  }
  const top = hi
  const bottom = lo
  const room = (hi - lo) * 0.08
  lo -= room
  hi += room
  const t0 = pts[0].t
  const t1 = pts[pts.length - 1].t
  const W = box.w - pad.l - pad.r
  const H = box.h - pad.t - pad.b
  const X = (t: number) => box.x + pad.l + (t1 === t0 ? W : ((t - t0) / (t1 - t0)) * W)
  const Y = (v: number) => box.y + pad.t + (1 - (v - lo) / (hi - lo)) * H

  if (p.full) {
    // value labels on the right (top, bottom, and the zero or reference level) over faint hairlines; times below
    const t = palette()
    for (const v of level === undefined || level === top || level === bottom ? [top, bottom] : [top, bottom, level]) {
      const y = Y(v)
      g.save()
      g.globalAlpha = 0.35
      g.fillStyle = t.text3
      g.fillRect(box.x + pad.l, Math.round(y), W, 1)
      g.restore()
      text(p, compact(v), box.x + box.w - 2, y, 'right', t.text3)
    }
    if (t1 > t0) {
      const by = box.y + box.h - 9
      const secs = t1 - t0 < 180_000 // a short span reads 10:28:05 … 10:28:17, not 10:28 three times
      text(p, fmtUtc(t0, secs), box.x + pad.l, by, 'left', t.text3)
      if (W > 360) text(p, fmtUtc((t0 + t1) / 2, secs), X((t0 + t1) / 2), by, 'center', t.text3)
      text(p, fmtUtc(t1, secs), box.x + pad.l + W, by, 'right', t.text3)
    }
  }
  if (level !== undefined && lo < level && hi > level) {
    const y = Y(level)
    dash(p, box.x + pad.l, y, box.x + pad.l + W, y, p.full ? 0.7 : 0.4)
  }

  const path = new Path2D()
  const trace: string[] = [] // data-trace: the line's points as fractions of the canvas, for whoever retraces it
  const f = (x: number, y: number) => trace.push(`${(x / p.w).toFixed(3)},${(y / p.h).toFixed(3)}`)
  const every = Math.max(1, Math.ceil(pts.length / 120))
  pts.forEach((q, i) => {
    const x = X(q.t)
    const y = Y(q.v)
    if (i === 0) path.moveTo(x, y)
    else if (step) {
      path.lineTo(x, Y(pts[i - 1].v))
      path.lineTo(x, y)
      if (i % every === 0 || i === pts.length - 1) f(x, Y(pts[i - 1].v))
    } else path.lineTo(x, y)
    if (i % every === 0 || i === pts.length - 1) f(x, y)
  })
  g.canvas.dataset.trace = trace.join(' ')
  const last = pts[pts.length - 1]
  const base = box.y + pad.t + H
  const area = new Path2D(path)
  area.lineTo(X(last.t), base)
  area.lineTo(X(pts[0].t), base)
  area.closePath()
  const fade = g.createLinearGradient(0, box.y + pad.t, 0, base)
  fade.addColorStop(0, p.ink)
  fade.addColorStop(1, 'rgba(0, 0, 0, 0)')
  g.globalAlpha = p.a * (p.lit ? 0.22 : 0.16)
  g.fillStyle = fade
  g.fill(area)

  g.globalAlpha = p.a
  g.strokeStyle = p.ink
  g.lineWidth = p.lw
  g.lineJoin = 'round'
  g.lineCap = 'round'
  g.stroke(path)

  const bx = X(last.t)
  const by = Y(last.v)
  const br = small ? 2.5 : 3.5
  g.fillStyle = p.bead
  g.globalAlpha = p.a * 0.28
  g.beginPath()
  g.arc(bx, by, br * 2.1, 0, Math.PI * 2)
  g.fill()
  g.globalAlpha = p.a
  g.beginPath()
  g.arc(bx, by, br, 0, Math.PI * 2)
  g.fill()
}

function ring(p: Pen, r: Reading) {
  const q = r.ring
  if (!q) return
  const { g } = p
  const size = Math.min(p.w, p.h)
  const lw = p.full ? Math.max(10, size * 0.06) : Math.max(2.5, size * 0.1)
  const R = size / 2 - lw / 2 - 1
  const cx = p.w / 2
  const cy = p.h / 2
  const arc = (radius: number, width: number, frac: number, alpha: number) => {
    g.strokeStyle = p.ink
    g.lineWidth = width
    g.lineCap = 'round'
    g.globalAlpha = p.a * alpha * 0.16
    g.beginPath()
    g.arc(cx, cy, radius, 0, Math.PI * 2)
    g.stroke()
    const f = Math.min(1, Math.max(0, frac))
    if (!(f > 0)) return
    g.globalAlpha = p.a * alpha
    g.beginPath()
    g.arc(cx, cy, radius, -Math.PI / 2, -Math.PI / 2 + f * Math.PI * 2)
    g.stroke()
  }
  const f = q.max > 0 ? Math.min(1, Math.max(0, q.value / q.max)) : 0
  arc(R, lw, f, 1)
  // The inner ring only where there is room to read it (the full view); a small plate keeps one ring and its bead.
  if (q.second && p.full && R - lw * 1.9 > 2) arc(R - lw * 1.9, lw * 0.55, q.second.max > 0 ? q.second.value / q.second.max : 0, 0.6)
  if (f > 0) {
    const a = -Math.PI / 2 + f * Math.PI * 2
    const bx = cx + R * Math.cos(a)
    const by = cy + R * Math.sin(a)
    g.fillStyle = p.bead
    g.globalAlpha = p.a * 0.28
    g.beginPath()
    g.arc(bx, by, lw * 1.1, 0, Math.PI * 2)
    g.fill()
    g.globalAlpha = p.a
    g.beginPath()
    g.arc(bx, by, lw * 0.62, 0, Math.PI * 2)
    g.fill()
  }
  g.globalAlpha = p.a
}

// most: small boxes draw fewer rows (the top ones; both ends when the bars diverge)
function bars(p: Pen, r: Reading, most = Infinity) {
  const all = r.bars ?? []
  const top = Math.ceil(most / 2)
  const list = all.length <= most ? all : all.some((b) => b.value < 0) ? [...all.slice(0, top), ...all.slice(-(most - top))] : all.slice(0, most)
  if (!list.length) return
  const t = palette()
  const neg = list.some((b) => b.value < 0)
  // One outlier would flatten every other bar (one launch's $5k of fees beside the next at $400): the scale stops at
  // four times the next biggest, and a bar past it runs to the edge with a break cut near its end.
  const sizes = list.map((b) => Math.abs(b.value)).sort((a, b) => b - a)
  const max = Math.min(sizes[0], 4 * (sizes[1] || sizes[0])) || 1
  // The label column fits the widest label (the sandbox keeps 32 characters, ~220 px), capped at 40% of the width; a
  // label still too wide is cut with an ellipsis. A fixed 112 px column let "ETH/USDG, own fee, 0xa791" run under its
  // bar and into the amount of a short bar (seen in a user's screenshot on X, 18 Dec 2026).
  p.g.font = FONT
  const gap = 12
  const labelW = p.full ? Math.min(Math.ceil(Math.max(...list.map((b) => p.g.measureText(b.label).width))) + gap, p.w * 0.4) : 0
  const fit = (s: string) => {
    if (p.g.measureText(s).width <= labelW - gap) return s
    while (s.length > 1 && p.g.measureText(s + '…').width > labelW - gap) s = s.slice(0, -1)
    return s.trimEnd() + '…'
  }
  const x0 = labelW
  const x1 = p.w - (p.full && !neg ? 96 : 0)
  const cx = neg ? (x0 + x1) / 2 : x0
  const half = neg ? (x1 - x0) / 2 : x1 - x0
  const rowH = p.h / list.length
  const th = Math.max(2, Math.min(rowH * 0.62, p.full ? 22 : 10))
  list.forEach((b, i) => {
    const y = i * rowH + (rowH - th) / 2
    const len = Math.max(2, Math.min(1, Math.abs(b.value) / max) * half)
    const left = b.value < 0 ? cx - len : cx
    const down = (b.dir ?? (b.value < 0 ? 'down' : 'up')) === 'down'
    bar(p, left, y, len, th, down ? p.down : p.up)
    if (Math.abs(b.value) > max) for (const d of [8, 13]) p.g.clearRect(b.value < 0 ? left + d : left + len - d - 2, y, 2, th)
    if (p.full) {
      const mid = y + th / 2
      text(p, fit(b.label), 0, mid, 'left', t.text2)
      // diverging: the amount sits across the middle line from its bar; one-sided: after the bar
      if (neg) text(p, b.display, b.value < 0 ? cx + 8 : cx - 8, mid, b.value < 0 ? 'left' : 'right', t.text2)
      else text(p, b.display, left + len + 8, mid, 'left', t.text2)
    }
  })
  if (neg) dash(p, cx, 0, cx, p.h, p.full ? 0.6 : 0.4)
}

function stack(p: Pen, r: Reading) {
  const list = r.stack
  if (!list?.length) return
  const total = list.reduce((s, x) => s + Math.max(0, x.pct), 0) || 100
  // a panel-sized card (120 px and up) draws the thick bar its legend names; thumbnails keep a thin one
  const th = p.full ? Math.min(56, p.h) : p.h >= 120 ? 44 : Math.max(4, Math.min(p.h * 0.42, 18))
  const y = (p.h - th) / 2
  let x = 0
  list.forEach((seg, i) => {
    const w = (Math.max(0, seg.pct) / total) * p.w
    if (w <= 0) return
    bar(p, x, y, w - (x + w < p.w - 0.5 ? 2 : 0), th, p.ink, STACK_ALPHA[i] ?? 0.12)
    x += w
  })
}

function band(p: Pen, r: Reading) {
  const b = r.band
  if (!b || !(b.left + b.right > 0)) return
  const f = b.left / (b.left + b.right)
  if (!p.full) {
    const th = Math.max(4, Math.min(p.h * 0.42, 18))
    const y = (p.h - th) / 2
    bar(p, 0, y, f * p.w - 1, th, p.ink)
    bar(p, f * p.w + 1, y, (1 - f) * p.w - 1, th, p.ink, 0.32)
    dash(p, p.w / 2, y - 4, p.w / 2, y + th + 4, 0.6)
    return
  }
  const pct = (x: number) => Math.round(x * 100) + '%'
  text(p, `${b.leftLabel} ${pct(f)}`, 0, 10, 'left', p.up)
  text(p, `${pct(1 - f)} ${b.rightLabel}`, p.w, 10, 'right', p.down)
  bar(p, 0, 26, f * p.w - 1, 28, p.up)
  bar(p, f * p.w + 1, 26, (1 - f) * p.w - 1, 28, p.down)
  dash(p, p.w / 2, 20, p.w / 2, 60, 0.8)
  if (r.series?.length) line(p, r, false, { x: 0, y: 76, w: p.w, h: p.h - 76 }, 50)
}

// A tape: one thin bar per item, oldest left, newest at the right edge; buys up from the middle, sells down.
function tape(p: Pen, r: Reading) {
  const list = r.bars
  if (!list?.length) return
  const max = Math.max(...list.map((b) => Math.abs(b.value))) || 1
  const cw = p.w / Math.max(list.length, 12)
  const mid = p.h / 2
  list.forEach((b, i) => {
    const h = Math.max(1.5, Math.sqrt(Math.abs(b.value) / max) * (mid - 2))
    const x = p.w - (list.length - i) * cw + cw * 0.2
    const up = b.value >= 0
    bar(p, x, up ? mid - h : mid, cw * 0.6, h, up ? p.up : p.down, p.full || up ? 1 : 0.45)
  })
  dash(p, 0, mid, p.w, mid, 0.35)
}

function draw(c: HTMLCanvasElement, props: ReadoutProps) {
  const { kind, reading: r, variant, width: w, height: h } = props
  const dpr = window.devicePixelRatio || 1
  const scale = variant === 'plate' || variant === 'lit' ? Math.min(3, dpr * 1.4) : Math.min(2, dpr)
  const bw = Math.max(1, Math.round(w * scale))
  const bh = Math.max(1, Math.round(h * scale))
  if (c.width !== bw) c.width = bw
  if (c.height !== bh) c.height = bh
  delete c.dataset.trace
  const g = c.getContext('2d')
  if (!g) return
  g.setTransform(bw / w, 0, 0, bh / h, 0, 0)
  g.clearRect(0, 0, w, h)
  if (!r || w < 4 || h < 4) return
  const t = palette()
  const lit = variant === 'lit'
  const full = variant === 'full'
  const ink = lit ? t.lit : t.magenta
  const p: Pen = {
    g, w, h, full, lit, ink,
    a: variant === 'plate' ? 1 - 0.45 * Math.min(1, Math.max(0, props.depth ?? 0)) : 1,
    bead: lit ? '#fff' : t.light,
    up: full ? t.up : ink,
    down: full ? t.down : ink,
    lw: lit ? 2.5 : variant === 'plate' || full ? 2 : 1.5,
  }
  g.globalAlpha = p.a
  if (kind === 'line' || kind === 'step') line(p, r, kind === 'step')
  else if (kind === 'ring') ring(p, r)
  else if (kind === 'bars') bars(p, r, variant === 'thumb' ? 6 : Infinity)
  else if (kind === 'stack') stack(p, r)
  else if (kind === 'band') band(p, r)
  else tape(p, r)
}

interface Painter {
  props: ReadoutProps
  last: number
  timer: number
  near: boolean
  pending: boolean
  kick?: () => void
  shown?: Reading // what the canvas shows now; mid-glide, the mixed reading
  glide: number
}

export const Readout = memo(function Readout(props: ReadoutProps) {
  const ref = useRef<HTMLCanvasElement>(null)
  const st = useRef<Painter>({ props, last: 0, timer: 0, near: true, pending: false, glide: 0 })
  st.current.props = props

  useEffect(() => {
    const s = st.current
    const c = ref.current
    if (!c) return
    const paint = () => {
      const now = performance.now()
      const from = now - s.last < 2_000 ? s.shown : undefined // back in view after a while: no long glide
      const to = s.props.reading
      s.timer = 0
      s.pending = false
      s.last = now
      cancelAnimationFrame(s.glide)
      if (!from || !to || from === to || still.matches || s.props.kind === 'table') {
        if (to && !s.shown && !still.matches) c.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: 'ease-out' })
        s.shown = to
        draw(c, s.props)
        return
      }
      const ms = GLIDE_MS[s.props.variant]
      const step = (t: number) => {
        const k = Math.min(1, Math.max(0, (t - now) / ms))
        s.shown = k < 1 ? mix(from, to, 1 - (1 - k) ** 3) : to
        draw(c, { ...s.props, reading: s.shown })
        if (k < 1) s.glide = requestAnimationFrame(step)
      }
      s.glide = requestAnimationFrame(step)
    }
    s.kick = () => {
      if (!s.near) {
        s.pending = true
        return
      }
      if (s.timer) return
      const wait = s.last + EVERY_MS[s.props.variant] - performance.now()
      if (wait <= 0) paint()
      else s.timer = window.setTimeout(paint, wait)
    }
    const stop = watch(c, (near) => {
      s.near = near
      if (near && s.pending) s.kick?.()
    })
    // canvas text needs the web font: the full view draws once more when it is ready
    void document.fonts?.ready.then(() => {
      if (s.props.variant === 'full') {
        s.last = 0
        s.kick?.()
      }
    })
    return () => {
      stop()
      clearTimeout(s.timer)
      cancelAnimationFrame(s.glide)
      s.timer = 0
      s.kick = undefined
    }
  }, [])

  const { reading, width, height, kind, variant, depth } = props
  useEffect(() => {
    st.current.kick?.()
  }, [reading, width, height, kind, variant, depth])

  return <canvas ref={ref} className="tool-readout" style={{ width, height }} aria-hidden="true" />
})
