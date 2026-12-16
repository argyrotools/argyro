import { memo, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { HERO } from '../content/copy.ts'
import type { Reading, ToolMeta, ToolStatus } from '../contracts.ts'
import { binding } from '../swarm/look.ts'
import { Readout } from '../tools/Readout.tsx'
import { fill, fmtUtc } from '../ui/format.ts'

// One plate of the hero field: a slab of black optical glass (face + thickness + contact shadow) carrying a live tool.
// Face, top to bottom: name and UTC time, the reading, what it is (its label, then stats[0] where the row has room),
// then the readout. A phone plate drops the name's qualifier after the comma ("ETH flow, hourly" reads "ETH flow")
// so it fits a small face, and its third row carries the time, or the unit where the number needs one.
// Standby: body only, readout layer dimmed, no numbers. Stale: readout dimmed, "stale since". Lit: the whole body lit
// magenta, ink in --lit-ink.
// The lit layers are always in the DOM (opacity by class), so switching on is an opacity animation.

export interface PlateBox {
  w: number
  h: number
  t: number // thickness
}

interface PlateProps {
  meta: ToolMeta
  status: ToolStatus
  reading?: Reading
  box: PlateBox
  depth: number // 0 near .. 1 far
  lit: boolean
  phone: boolean
  href: string
}

// Fixed face rows (px): padding, name row, gaps, value line, stat row. The readout takes the rest of the height.
const FACE = { pad: 14, side: 16, name: 16, gap: 6, stat: 18, inkGap: 10 }
const PHONE_FACE = { pad: 10, side: 12, name: 14, gap: 4, stat: 14, inkGap: 8 }

export const valueSize = (h: number, phone: boolean, lit: boolean) =>
  phone ? (lit ? 28 : 20) : h >= 240 ? 30 : h >= 200 ? 28 : 26

// A long reading (a built tool's '313.9k gas') shrinks until it fits the face's width. Known limit: 0.6 em a character
// covers digits and most letters; measure the text if wide-letter values ever overflow.
const fitValue = (size: number, w: number, value = '') => Math.min(size, Math.floor(w / (0.6 * Math.max(1, value.length))))

export function inkBox(box: PlateBox, phone: boolean, lit: boolean) {
  const f = phone ? PHONE_FACE : FACE
  const v = Math.round(valueSize(box.h, phone, lit) * 1.08)
  return { w: box.w - 2 * f.side, h: Math.max(16, box.h - 2 * f.pad - f.name - f.gap - v - f.stat - f.inkGap) }
}

export const Plate = memo(function Plate({ meta, status, reading, box, depth, lit, phone, href }: PlateProps) {
  const r = status === 'standby' ? undefined : reading
  const stale = !!r && status !== 'live'
  const time = r ? fill(stale ? HERO.plateStale : HERO.plateUpdated, { time: fmtUtc(r.at, !stale) }) : ''
  const stat = r?.stats?.[0]
  const ink = inkBox(box, phone, lit)
  const label = r ? `${meta.name}: ${r.value}, ${r.label}, updated ${fmtUtc(r.at)} UTC` : meta.name
  const dir = !lit && (r?.dir === 'up' || r?.dir === 'down') ? ' ' + r.dir : ''
  const state = r ? (stale ? ' is-stale' : ' is-live') : ' is-standby'

  return (
    <Link to={href} className={'hero-plate' + state + (lit ? ' is-lit' : '') + (phone ? ' is-phone' : '')} aria-label={label}
      style={{ '--t': box.t + 'px', '--depth': depth } as CSSProperties}>
      <span className="hero-shadow hero-body" aria-hidden="true" />
      <span className="hero-spill hero-lit" aria-hidden="true" />
      <span className="hero-edge hero-edge-front hero-body" aria-hidden="true"><span className="hero-edge-lit hero-lit" /></span>
      <span className="hero-edge hero-edge-left hero-body" aria-hidden="true"><span className="hero-edge-lit hero-lit" /></span>
      <span className="hero-edge hero-edge-right hero-body" aria-hidden="true"><span className="hero-edge-lit hero-lit" /></span>
      <span className="hero-face hero-body" aria-hidden="true">
        <span className="hero-face-lit hero-lit" />
        <span className="hero-pl-head">
          <span className="hero-pl-name">{phone ? meta.name.split(',')[0] : meta.name}</span>
          {!phone && <span className="hero-pl-time num">{time}</span>}
        </span>
        <span className="hero-pl-nums">
          <span className={'hero-pl-value num' + dir} style={{ fontSize: fitValue(valueSize(box.h, phone, lit), ink.w, r?.value) }} data-live={binding(meta.slug)}>{r?.value}</span>
          {phone ? (
            <span className="hero-pl-stat num">{r?.unit ?? time}</span>
          ) : (
            // One line: the label, then stats[0] if it fits beside it (otherwise it wraps out of sight).
            <span className="hero-pl-stat">
              {r && <span className="hero-pl-label">{r.label}</span>}
              {stat && (
                <span className="hero-pl-more">
                  {stat.label} <span className="num">{stat.value}</span>
                </span>
              )}
            </span>
          )}
        </span>
        <span className="hero-ink-box" style={{ width: ink.w, height: ink.h }}>
          <span className="hero-ink">
            <span className="hero-ink-in">
              <Readout kind={meta.readout} reading={r} variant={lit ? 'lit' : 'plate'} width={ink.w} height={ink.h} depth={depth} />
            </span>
          </span>
          <span className="hero-bead" />
        </span>
      </span>
    </Link>
  )
})
