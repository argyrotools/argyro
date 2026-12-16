import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import type { BuildStage } from '../contracts.ts'
import { getTool } from '../tools/registry.ts'
import { useTool } from '../tools/runtime.ts'
import { EASE_IN, EASE_IN_OUT, EASE_OUT, LIFT_U, ON, placeBead, plateParts, popBead, reducedMotion, slotTransform, switchOn } from './opening.ts'
import { Plate } from './Plate.tsx'

// The field of glass plates: DOM plates in CSS 3D on one tilted plane.
// Each layout is drawn at a fixed reference size and the stage is scaled by u = width / reference. A layout with
// `cover` scales to cover its box instead (centred, cropped at the sides or the top) and hangs `drop` below it.
// Used by the home (backdrop, chapter 01's shelf, chapter 02's cluster) and the explore pages' bands.

interface Slot {
  x: number // plane px, top-left
  y: number
  w: number
  h: number
  t: number // thickness
  row: number
}

export interface FieldLayout {
  name: 'desk' | 'tab' | 'phone'
  stage: { w: number; h: number; persp: number; originY: string; cover?: boolean; drop?: number }
  plane: { left: number; top: number; width: number; height: number; tilt: number }
  rows: { opacity: number; depth: number }[]
  slots: Slot[]
  newest: number // the nearest slot, right of the input: the lit plate lands here
  far: number // when a tool from outside the field is lit, the plate in this slot gives way
  tools: string[] // slug per slot, shelf tools spread so no two neighbours share a readout kind
  lift: number // the lit plate tilts this far toward the viewer (deg)
  slide: number // the newest plate slides in from this far nearer (plane px)
  glow?: number // a slot whose plate stays half lit (the home's backdrop)
}

// Put slug in the newest slot. A plate already on the field swaps places with the lit one; a tool from outside the
// field takes the newest slot and the old lit plate moves to the far slot, whose tool leaves the field.
export function swapInto(order: string[], slug: string, layout: FieldLayout): string[] {
  const next = [...order]
  const i = next.indexOf(slug)
  if (i === layout.newest) return next
  if (i >= 0) {
    next[i] = next[layout.newest]
    next[layout.newest] = slug
  } else {
    next[layout.far] = next[layout.newest]
    next[layout.newest] = slug
  }
  return next
}

// At most one update every ms: plates redraw at 2 Hz (lit 4 Hz, phone 1 Hz) however fast the tool runs.
function useThrottled<T>(value: T, ms: number): T {
  const [shown, setShown] = useState(value)
  const last = useRef(0)
  useEffect(() => {
    const wait = last.current + ms - performance.now()
    if (wait <= 0) {
      last.current = performance.now()
      setShown(value)
      return
    }
    const id = setTimeout(() => {
      last.current = performance.now()
      setShown(value)
    }, wait)
    return () => {
      clearTimeout(id)
    }
  }, [value, ms])
  return shown
}

interface SlotProps {
  slug: string
  index: number
  layout: FieldLayout
  lit: boolean
  input?: string
  enabled: boolean
  building: BuildStage | null
}

const STAGES: BuildStage[] = ['reading', 'data', 'writing', 'testing', 'live']

function PlateSlot({ slug, index, layout, lit, input, enabled, building }: SlotProps) {
  const meta = getTool(slug)
  const phone = layout.name === 'phone'
  const state = useTool(slug, { input, enabled })
  const shown = useThrottled(state, lit ? 250 : phone ? 1000 : 500)
  const slot = layout.slots[index]
  const newest = index === layout.newest
  const lift = newest ? layout.lift : 0
  if (!meta) return null
  const href = '/t/' + slug + (input ? '?token=' + input : '')
  const step = newest && building ? STAGES.indexOf(building) + 1 : 0
  return (
    <li
      className={'hero-slot' + (step ? ' is-building' : '')}
      data-slug={slug}
      data-newest={newest ? '' : undefined}
      data-x={slot.x}
      data-y={slot.y}
      data-lift={lift}
      data-bead={meta.readout === 'line' || meta.readout === 'step' ? '1' : '0'}
      data-glow={index === layout.glow ? '' : undefined}
      style={{
        width: slot.w,
        height: slot.h,
        transform: slotTransform(slot.x, slot.y, 0, lift),
        '--row-o': layout.rows[slot.row].opacity,
        '--lift': lift,
      } as CSSProperties}
    >
      <Plate meta={meta} status={shown.status} reading={shown.reading} box={slot} depth={layout.rows[slot.row].depth}
        lit={lit && !step} phone={phone} href={href} />
      {step > 0 && (
        <span className="hero-outline" data-step={step} aria-hidden="true">
          <i /> <i /> <i /> <i />
        </span>
      )}
    </li>
  )
}

interface FieldProps {
  layout: FieldLayout
  order: string[]
  lit: string
  input?: string
  n: number // request counter: a new value means the builder asked for `lit` (re-pop when already lit)
  label: string
  building: BuildStage | null
}

export function PlateField({ layout, order, lit, input, n, label, building }: FieldProps) {
  const planeRef = useRef<HTMLUListElement>(null)
  const fieldRef = useRef<HTMLDivElement>(null)
  const [enabled, setEnabled] = useState(true)
  const [fit, setFit] = useState({ u: 1, x: 0, y: 0 })

  // u follows the field's width (desktop) or covers the band (tablet, phone). Measured before the first paint.
  useLayoutEffect(() => {
    const el = fieldRef.current
    if (!el) return
    const { w, h, cover, drop = 0 } = layout.stage
    const measure = () => {
      const W = el.clientWidth
      const u = cover ? Math.max(W / w, el.clientHeight / (h - drop)) : W / w
      setFit({ u, x: (W - w * u) / 2, y: drop * u })
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => {
      ro.disconnect()
    }
  }, [layout])

  // Plates read data and redraw only while the hero is on screen and the tab is visible.
  useEffect(() => {
    const el = fieldRef.current
    if (!el) return
    let seen = true
    const sync = () => setEnabled(seen && document.visibilityState === 'visible')
    const io = new IntersectionObserver(([e]) => {
      seen = e.isIntersecting
      sync()
    })
    io.observe(el)
    document.addEventListener('visibilitychange', sync)
    return () => {
      io.disconnect()
      document.removeEventListener('visibilitychange', sync)
    }
  }, [])

  // A new request: FLIP the plates that changed slots (plane space, 600 ms), switch the new lit plate on after it
  // lands, dim the old one. Already lit: re-pop the bead only.
  const prev = useRef({ order, lit, n })
  useLayoutEffect(() => {
    const p = prev.current
    prev.current = { order, lit, n }
    const plane = planeRef.current
    if (p.n === n || !plane || reducedMotion()) return
    const el = (slug: string) => plane.querySelector<HTMLElement>(`[data-slug="${slug}"]`)
    const liftAt = (i: number) => (i === layout.newest ? layout.lift : 0)
    let moved = false
    order.forEach((slug, i) => {
      const node = el(slug)
      const j = p.order.indexOf(slug)
      if (!node || j === i) return
      const to = layout.slots[i]
      moved = true
      if (j < 0) {
        // New on the field: slides in like the opening plate.
        const o = { duration: 600, easing: EASE_OUT, fill: 'backwards' as const }
        node.animate({ transform: [slotTransform(to.x, to.y + layout.slide, LIFT_U, liftAt(i)), slotTransform(to.x, to.y, 0, liftAt(i))] }, o)
        for (const b of plateParts(node).body) b.animate({ opacity: [0, Number(getComputedStyle(b).opacity)] }, o)
        return
      }
      const from = layout.slots[j]
      // On the way it dims, so its reading never shows in the gaps it crosses.
      for (const b of plateParts(node).body) {
        const o = Number(getComputedStyle(b).opacity)
        b.animate({ opacity: [o, o * 0.2, o] }, { duration: 600, easing: EASE_IN_OUT })
      }
      node.animate({
        transform: [
          slotTransform(from.x + (from.w - to.w) / 2, from.y + from.h - to.h, 0, liftAt(j), from.w / to.w, from.h / to.h),
          slotTransform(to.x, to.y, 0, liftAt(i)),
        ],
      }, { duration: 600, easing: EASE_IN_OUT })
    })
    const old = p.lit !== lit ? el(p.lit) : null
    if (old) for (const l of plateParts(old).lit) l.animate({ opacity: [1, 0] }, { duration: ON.faceDur, easing: EASE_IN })
    const now = el(lit)
    if (!now) return
    const at = moved ? 600 : 0
    const bead = now.dataset.bead === '1'
    if (p.lit === lit && !moved) {
      if (bead) {
        placeBead(now)
        popBead(now, 0)
      }
      return
    }
    switchOn(now, at, bead)
    const t = window.setTimeout(() => placeBead(now), at + ON.bead - 40)
    return () => {
      clearTimeout(t)
    }
  }, [order, lit, n, layout])

  const { stage, plane } = layout
  return (
    <div className="hero-field" ref={fieldRef} data-tidy-ignore>
      <div
        className="hero-stage"
        style={{
          width: stage.w,
          height: stage.h,
          transform: `translate(${fit.x}px, ${fit.y}px) scale(${fit.u})`,
          perspective: stage.persp + 'px',
          perspectiveOrigin: '50% ' + stage.originY,
        }}
      >
        <ul
          className="hero-plane"
          ref={planeRef}
          aria-label={label}
          style={{
            left: plane.left,
            top: plane.top,
            width: plane.width,
            height: plane.height,
            '--tilt': plane.tilt + 'deg',
          } as CSSProperties}
        >
          {order.map((slug, i) => slug && (
            <PlateSlot key={slug} slug={slug} index={i} layout={layout} lit={slug === lit} input={slug === lit ? input : undefined}
              enabled={enabled} building={building} />
          ))}
        </ul>
      </div>
    </div>
  )
}
