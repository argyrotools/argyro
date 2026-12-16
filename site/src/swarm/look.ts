// The swarm's look: argyro and the twelve shelf tools, each with its own hue and real logo, and everything the engine
// draws them with. Six cursor shapes in one style (a glass body lit at the tip and dark at the tail, a light edge, a
// soft dark shadow, never a coloured glow), the name pill (dark glass, mono name in the agent's hue) and the overlays
// (selection, badge, caret, marquee, click ring). Every sprite is drawn once per agent at the screen's pixel ratio.

import { HOME } from '../content/copy.ts'
import { coinLogo } from '../tools/lib.ts'
import { getTool } from '../tools/registry.ts'

export type Shape = 'arrow' | 'ibeam' | 'cross' | 'pen' | 'copy' | 'grab'
export const SHAPES: Shape[] = ['arrow', 'ibeam', 'cross', 'pen', 'copy', 'grab']

export interface Agent {
  name: string
  hue: string
  logo: string
}

const CHAIN_MARK = '/logos/sources/robinhood-chain.svg'
const ETH = coinLogo('ETH')

// Magenta is argyro's alone. The tools' hues all sit at least 25 (CIEDE2000) from it and read at 8:1 or better on
// the pill. A tool on one coin carries that coin's logo; one that reads many carries its source's.
export const AGENTS: Agent[] = ([
  [HOME.agent, '#F527D0', '/brand/mark.svg'],
  ['swap-cost', '#5EE6C8', ETH],
  ['eth-price', '#6EE7E7', ETH],
  ['eth-depth', '#7FD3FF', ETH],
  ['eth-flow', '#B8F06A', ETH],
  ['big-prints', '#FF8F6B', ETH],
  ['creator-fees', '#FFC24D', CHAIN_MARK],
  ['chain-pulse', '#DCD8E4', CHAIN_MARK],
  ['launch-race', '#A8A2FF', CHAIN_MARK],
  ['graduation-watch', '#7CF0A0', CHAIN_MARK],
  ['launch-check', '#F5EE84', CHAIN_MARK],
  ['top-holders', '#F2D59B', CHAIN_MARK],
  ['launch-flow', '#FFA8A0', CHAIN_MARK],
] as const).map(([name, hue, logo]) => ({ name, hue, logo }))

export const agentOf = (name: string) => AGENTS.find((a) => a.name === name) ?? AGENTS[0]

// The data a tool's plate is bound to, from its first call: 'ETH pools · /api/eth'. A path's placeholders show as '…'
// ('/api/tokens/…/holders').
export function binding(slug: string): string {
  const c = getTool(slug)?.calls[0]
  if (!c) return ''
  const w = c.call.split(' ')
  if (c.source === 'robinhood') return `Robinhood Chain rpc · ${w[0]}`
  return `${c.source === 'pools' ? 'ETH pools' : 'launches'} · ${(w[1] ?? w[0]).split('?')[0].replace(/\{\w+\}/g, '…')}`
}

export const MONO = '"Commit Mono", ui-monospace, Menlo, monospace'
const EDGE = '#F4F0F3'
const NIGHT = '#050505'

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  return [n >> 16, (n >> 8) & 255, n & 255]
}
// hex mixed toward white (to 255) or black (to 0) by f
const mix = (hex: string, to: number, f: number) => `rgb(${rgb(hex).map((c) => Math.round(c + (to - c) * f)).join(',')})`
export const alpha = (hex: string, a: number) => `rgba(${rgb(hex).join(',')},${a})`

type G = CanvasRenderingContext2D

// The glass body: lit at the tip, dark at the tail, a soft dark shadow, then the light edge.
function glass(g: G, path: Path2D, hue: string, x0: number, y0: number, x1: number, y1: number, k: number) {
  const gr = g.createLinearGradient(x0, y0, x1, y1)
  gr.addColorStop(0, mix(hue, 255, 0.42))
  gr.addColorStop(0.5, hue)
  gr.addColorStop(1, mix(hue, 0, 0.45))
  g.save()
  g.shadowColor = 'rgba(0,0,0,0.5)'
  g.shadowBlur = 4 * k // shadows ignore the transform: device px
  g.shadowOffsetY = 1.5 * k
  g.fillStyle = gr
  g.fill(path)
  g.restore()
  g.lineJoin = 'round'
  g.lineWidth = 1.25
  g.strokeStyle = EDGE
  g.stroke(path)
}

// Thin shapes (i-beam, crosshair): a light outline under a stroke of the hue, with the same shadow.
function rod(g: G, path: Path2D, hue: string, k: number, cap: CanvasLineCap = 'round') {
  g.save()
  g.lineCap = cap
  g.lineJoin = 'miter'
  g.shadowColor = 'rgba(0,0,0,0.5)'
  g.shadowBlur = 4 * k
  g.shadowOffsetY = 1.5 * k
  g.lineWidth = 3.75
  g.strokeStyle = EDGE
  g.stroke(path)
  g.restore()
  g.lineCap = cap
  g.lineWidth = 1.5
  g.strokeStyle = hue
  g.stroke(path)
}

const poly = (pts: number[]) => {
  const p = new Path2D()
  for (let i = 0; i < pts.length; i += 2) p[i ? 'lineTo' : 'moveTo'](pts[i], pts[i + 1])
  p.closePath()
  return p
}

// The arrow: our own, slimmer and sharper than the stock one, 11.6 x 17.7 px; the tip is the hot spot.
const ARROW = [0, 0, 0, 15.4, 4, 11.75, 6.75, 17.7, 9.05, 16.7, 6.35, 10.95, 11.6, 10.95]

function arrow(g: G, hue: string, k: number) {
  glass(g, poly(ARROW), hue, 0, 0, 7, 17, k)
  g.lineWidth = 0.8
  g.strokeStyle = 'rgba(255,255,255,0.5)'
  g.beginPath()
  g.moveTo(1.2, 3.4)
  g.lineTo(1.2, 12.2)
  g.stroke()
}

function paint(g: G, shape: Shape, hue: string, k: number) {
  if (shape === 'arrow' || shape === 'copy') {
    arrow(g, hue, k)
    if (shape === 'copy') {
      g.beginPath()
      g.arc(11.6, 15.8, 4.1, 0, Math.PI * 2)
      g.fillStyle = NIGHT
      g.fill()
      g.lineWidth = 1
      g.strokeStyle = hue
      g.stroke()
      g.lineWidth = 1.1
      g.strokeStyle = EDGE
      g.beginPath()
      g.moveTo(9.6, 15.8)
      g.lineTo(13.6, 15.8)
      g.moveTo(11.6, 13.8)
      g.lineTo(11.6, 17.8)
      g.stroke()
    }
  } else if (shape === 'ibeam') {
    // square serifs, square ends: an editor's caret, not a bone
    const p = new Path2D()
    p.moveTo(-3, -8.25)
    p.lineTo(3, -8.25)
    p.moveTo(0, -8.25)
    p.lineTo(0, 8.25)
    p.moveTo(-3, 8.25)
    p.lineTo(3, 8.25)
    rod(g, p, hue, k, 'butt')
  } else if (shape === 'cross') {
    const p = new Path2D()
    for (const [a, b, c, d] of [[-8, 0, -2.6, 0], [2.6, 0, 8, 0], [0, -8, 0, -2.6], [0, 2.6, 0, 8]]) {
      p.moveTo(a, b)
      p.lineTo(c, d)
    }
    rod(g, p, hue, k)
    g.fillStyle = hue
    g.beginPath()
    g.arc(0, 0, 0.9, 0, Math.PI * 2)
    g.fill()
  } else if (shape === 'pen') {
    // A nib pointing down and to the left: the tip is the hot spot, the barrel runs up and to the right.
    g.save()
    g.rotate(-Math.PI / 4)
    const p = new Path2D()
    p.moveTo(0, 0)
    p.lineTo(5.6, -3.3)
    p.lineTo(13.4, -3.3)
    p.arc(13.4, 0, 3.3, -Math.PI / 2, Math.PI / 2)
    p.lineTo(5.6, 3.3)
    p.closePath()
    glass(g, p, hue, 0, 0, 16, 0, k)
    g.lineWidth = 0.8
    g.strokeStyle = 'rgba(5,5,5,0.75)'
    g.beginPath()
    g.moveTo(1.4, 0)
    g.lineTo(5, 0)
    g.stroke()
    g.strokeStyle = 'rgba(255,255,255,0.55)'
    g.beginPath()
    g.moveTo(7.4, -3)
    g.lineTo(7.4, 3)
    g.stroke()
    g.restore()
  } else {
    // grab: a closed hand seen from above, four knuckles and the thumb; the palm's centre is the hot spot. The light
    // edge is stroked first and the glass filled over it, so only the outline of the whole hand shows, notched
    // between the knuckles.
    const p = new Path2D()
    p.roundRect(-5.2, -2.4, 10.6, 8.8, [2, 2, 3.6, 3.6])
    const tops = [-5.6, -6.5, -6.3, -5.4]
    ;[-5.2, -2.55, 0.1, 2.75].forEach((x, i) => p.roundRect(x, tops[i], 2.65, 6, 1.32))
    p.roundRect(-7.9, -0.8, 3.9, 5.4, 1.95)
    g.save()
    g.shadowColor = 'rgba(0,0,0,0.5)'
    g.shadowBlur = 4 * k
    g.shadowOffsetY = 1.5 * k
    g.lineJoin = 'round'
    g.lineWidth = 2.5
    g.strokeStyle = EDGE
    g.stroke(p)
    g.restore()
    const gr = g.createLinearGradient(0, -6.5, 0, 6.4)
    gr.addColorStop(0, mix(hue, 255, 0.42))
    gr.addColorStop(0.5, hue)
    gr.addColorStop(1, mix(hue, 0, 0.45))
    g.fillStyle = gr
    g.fill(p)
    g.lineWidth = 0.75
    g.lineCap = 'round'
    g.strokeStyle = 'rgba(5,5,5,0.5)'
    g.beginPath()
    for (const x of [-2.55, 0.1, 2.75]) {
      g.moveTo(x, -4.4)
      g.lineTo(x, -2.2)
    }
    g.moveTo(-4.6, 0.4)
    g.quadraticCurveTo(-3.6, 2, -4.4, 3.8)
    g.stroke()
  }
}

// Where each shape's hot spot sits inside its sprite box (CSS px), and the box's size.
const PAD = 8
const BOX: Record<Shape, [number, number, number, number]> = {
  // [hot spot x, hot spot y, width, height]
  arrow: [PAD, PAD, 12 + 2 * PAD, 18 + 2 * PAD],
  copy: [PAD, PAD, 16 + 2 * PAD, 20 + 2 * PAD],
  ibeam: [5 + PAD, 10 + PAD, 10 + 2 * PAD, 20 + 2 * PAD],
  cross: [9 + PAD, 9 + PAD, 18 + 2 * PAD, 18 + 2 * PAD],
  pen: [PAD, 14 + PAD, 16 + 2 * PAD, 16 + 2 * PAD],
  grab: [8 + PAD, 7 + PAD, 16 + 2 * PAD, 15 + 2 * PAD],
}

export interface Sprite {
  img: HTMLCanvasElement
  ox: number // hot spot, CSS px from the sprite's top-left
  oy: number
  w: number // CSS px
  h: number
}

function canvas(w: number, h: number, k: number): [HTMLCanvasElement, G] {
  const c = document.createElement('canvas')
  c.width = Math.ceil(w * k)
  c.height = Math.ceil(h * k)
  const g = c.getContext('2d')!
  g.scale(k, k)
  return [c, g]
}

// k: device px per CSS px; z: the cursor's own scale (0.9 on phones).
export function shapeSprite(shape: Shape, hue: string, k: number, z: number): Sprite {
  const [ox, oy, w, h] = BOX[shape]
  const [img, g] = canvas(w * z, h * z, k)
  g.scale(z, z)
  g.translate(ox, oy)
  paint(g, shape, hue, k * z)
  return { img, ox: ox * z, oy: oy * z, w: w * z, h: h * z }
}

export const PILL_H = 18

// The name pill: dark glass, 18 px high, radius 5, a 1 px edge in the hue at 55 %; the round logo, the name in the
// hue, and room at the right for the working dot (drawn live by the engine at dotX).
export function pillSprite(a: Agent, logo: CanvasImageSource | null, k: number, z: number): Sprite & { dotX: number } {
  const probe = document.createElement('canvas').getContext('2d')!
  probe.font = `11px ${MONO}`
  const tw = Math.ceil(probe.measureText(a.name).width)
  const w = 20 + tw + 15
  const [img, g] = canvas(w * z, PILL_H * z, k)
  g.scale(z, z)
  g.beginPath()
  g.roundRect(0.5, 0.5, w - 1, PILL_H - 1, 5)
  g.fillStyle = 'rgba(14,9,16,0.88)'
  g.fill()
  g.lineWidth = 1
  g.strokeStyle = alpha(a.hue, 0.55)
  g.stroke()
  if (logo) {
    g.save()
    g.beginPath()
    g.arc(9, 9, 6, 0, Math.PI * 2)
    g.clip()
    g.fillStyle = NIGHT
    g.fill()
    g.drawImage(logo, 3, 3, 12, 12)
    g.restore()
  }
  g.font = `11px ${MONO}`
  g.textBaseline = 'middle'
  g.fillStyle = a.hue
  g.fillText(a.name, 20, 9.5)
  return { img, ox: 0, oy: 0, w: w * z, h: PILL_H * z, dotX: (w - 8) * z }
}

// ---------- Overlays, drawn every frame in CSS px (the context carries the pixel ratio) ----------

// A 1 px line on whole device pixels.
export const crisp = (v: number, k: number) => (Math.round(v * k) + (Math.round(k) % 2) * 0.5) / k

export function selection(g: G, x0: number, y0: number, x1: number, y1: number, hue: string, k: number, fill = 0, handles = true) {
  const a = crisp(Math.min(x0, x1), k)
  const b = crisp(Math.min(y0, y1), k)
  const c = crisp(Math.max(x0, x1), k)
  const d = crisp(Math.max(y0, y1), k)
  if (fill) {
    g.fillStyle = alpha(hue, fill)
    g.fillRect(a, b, c - a, d - b)
  }
  g.lineWidth = 1
  g.strokeStyle = hue
  g.strokeRect(a, b, c - a, d - b)
  if (!handles) return
  g.fillStyle = NIGHT
  for (const [x, y] of [[a, b], [c, b], [a, d], [c, d]]) {
    g.fillRect(x - 2.5, y - 2.5, 5, 5)
    g.strokeRect(x - 2.5, y - 2.5, 5, 5)
  }
}

// A dark pill with mono text in the hue, its top at y: centred on x (start: its left edge at x), kept inside the
// window; returns its box.
export function badge(g: G, text: string, x: number, y: number, hue: string, W: number, z = 1, start = false) {
  g.font = `${10.5 * z}px ${MONO}`
  const w = Math.round(g.measureText(text).width + 14 * z)
  const h = Math.round(16 * z)
  const left = Math.round(Math.max(4, Math.min(W - w - 4, start ? x : x - w / 2)))
  const top = Math.round(y)
  g.beginPath()
  g.roundRect(left + 0.5, top + 0.5, w - 1, h - 1, 4)
  g.fillStyle = 'rgba(14,9,16,0.92)'
  g.fill()
  g.lineWidth = 1
  g.strokeStyle = alpha(hue, 0.45)
  g.stroke()
  g.textBaseline = 'middle'
  g.fillStyle = hue
  g.fillText(text, left + 7 * z, top + h / 2 + 0.5)
  return { x0: left, y0: top, x1: left + w, y1: top + h }
}

export function caret(g: G, x: number, y0: number, y1: number, hue: string, k: number) {
  g.fillStyle = hue
  g.fillRect(Math.round(x * k) / k, Math.round(y0 * k) / k, 1.5, Math.round((y1 - y0) * k) / k)
}

// The clear's marquee: dashes that march, over a 7 % fill.
export function marquee(g: G, x0: number, y0: number, x1: number, y1: number, hue: string, k: number, t: number) {
  const a = crisp(Math.min(x0, x1), k)
  const b = crisp(Math.min(y0, y1), k)
  const w = crisp(Math.max(x0, x1), k) - a
  const h = crisp(Math.max(y0, y1), k) - b
  g.fillStyle = alpha(hue, 0.07)
  g.fillRect(a, b, w, h)
  g.save()
  g.setLineDash([4, 3])
  g.lineDashOffset = -t * 28
  g.lineWidth = 1
  g.strokeStyle = hue
  g.strokeRect(a, b, w, h)
  g.restore()
}

// The click: a ring opens to r 12 and fades, p in 0..1 over 260 ms.
export function ring(g: G, x: number, y: number, p: number, hue: string) {
  const e = 1 - (1 - p) ** 3
  g.globalAlpha = (1 - p) * 0.9
  g.lineWidth = 1.25
  g.strokeStyle = hue
  g.beginPath()
  g.arc(x, y, 3 + 9 * e, 0, Math.PI * 2)
  g.stroke()
  g.globalAlpha = 1
}
