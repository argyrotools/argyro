import type Lenis from 'lenis'
import 'lenis/dist/lenis.css'

// One smooth-scroll instance for the whole app, loaded at the reader's first wheel, touch, click or key rather than
// with the page (the home never scrolls, and the first paint needs none of it); until then the browser scrolls by
// itself. Lenis honours prefers-reduced-motion by itself (1:1 scrolling) and idles its frame loop when nothing moves.
// The phone menu holds the page with lenis.stop() / lenis.start().
let inst: Lenis | null = null
let held = false
let asked = false
const WAKE = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const

function load() {
  if (asked) return
  asked = true
  for (const ev of WAKE) removeEventListener(ev, load, { capture: true })
  void import('lenis').then(({ default: L }) => {
    inst = new L({ autoRaf: true })
    if (held) inst.stop()
  })
}
for (const ev of WAKE) addEventListener(ev, load, { capture: true, passive: true })

export const lenis = {
  scrollTo(to: number | HTMLElement, o: { immediate?: boolean; force?: boolean } = {}) {
    if (inst) return inst.scrollTo(to, o)
    const behavior = o.immediate ? 'instant' : 'smooth'
    if (typeof to === 'number') window.scrollTo({ top: to, behavior })
    else to.scrollIntoView({ behavior })
  },
  resize: () => inst?.resize(),
  stop() {
    held = true
    load()
    inst?.stop()
  },
  start() {
    held = false
    inst?.start()
  },
}

import.meta.hot?.dispose(() => inst?.destroy())
