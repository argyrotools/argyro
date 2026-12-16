// What each screen is built from. A plan holds no copy of its own: it picks the page's own elements, when the build
// starts, and says how each one is built (engine.ts, Kind). The home's frame is built once, on the first load; each
// chapter's stage on every visit. The explore pages' heads are built on load.

import { HOME } from '../content/copy.ts'
import type { B1, Plan, Spec } from './engine.ts'
import { binding } from './look.ts'

type El = HTMLElement | null | undefined
const ARGYRO = HOME.agent

// Laid out (a display: none element has no box to build).
const all = (root: ParentNode | null | undefined, sel: string) =>
  root ? [...root.querySelectorAll<HTMLElement>(sel)].filter((el) => el.getClientRects().length > 0) : []
const one = (root: ParentNode | null | undefined, sel: string): HTMLElement | null => all(root, sel)[0] ?? null
const face = (slot: El) => slot?.querySelector<HTMLElement>('.hero-face') ?? slot

const text = (out: Spec[], el: El, more: Partial<Spec> = {}) => {
  if (el) out.push({ el, kind: 'type', ...more })
}

// Copies: each alt-dragged out of the one before it (one agent's next copy starts where its last one landed), or,
// with two agents to spare, out of the one two before it (the second out of the first), so two copy at once.
const dups = (out: Spec[], els: HTMLElement[], step = 1, more: Partial<Spec> = {}) => {
  for (let i = 1; i < els.length; i++) out.push({ el: els[i], kind: 'dup', src: els[Math.max(0, i - step)], ...more })
}

// A button or a chip: the box drawn, then its label typed.
function button(out: Spec[], el: El, more: Partial<Spec> = {}) {
  if (!el) return
  out.push({ el, kind: 'box' })
  text(out, el.querySelector<HTMLElement>(':scope > [data-label]'), more)
}

// A plate: its own agent drags it out from its far corner, the badge naming its data, then traces its readout (the
// drag ends just above the readout's start); its reading is typed by an agent already waiting there (read: false, it
// lands with the glass).
// dark: the opening's plate, landed as standby glass for the request to light.
function plate(out: Spec[], slot: HTMLElement, o: { dark?: boolean; read?: boolean } = {}) {
  const slug = slot.dataset.slug ?? ''
  const label = binding(slug)
  out.push({ el: slot, kind: 'plate', who: slug, slug, label, dark: o.dark, back: true })
  if (o.dark) return
  const value = slot.querySelector<HTMLElement>('.hero-pl-value')
  if (o.read !== false) out.push({ el: value, kind: 'read', slug, label, gate: () => !!value?.textContent, early: true, rank: -1 })
  out.push({ el: slot.querySelector<HTMLElement>('.hero-ink-box'), kind: 'spark', who: slug, slug, early: true })
}

// The live numbers in el (or el itself): each typed digit by digit, the badge naming its source.
function reads(out: Spec[], el: El, slug?: string, more: Partial<Spec> = {}) {
  const nums = el?.dataset.live ? [el] : all(el, '[data-live]')
  for (const n of nums) out.push({ el: n, kind: 'read', label: n.dataset.live, slug, gate: () => !!n.textContent, ...more })
}

// The frame: mark and name, the ETH chip, the chapter index (the first row typed, the others copied out of it and
// each other), the counter, the live strip (its rules drawn end to end while its label is typed and its list pasted
// in) and the footer, pasted. What sits in the corners (the name, the ETH chip and its price, the counter, the strip's
// label) and the footer are done in the first wave, so no agent crosses the window for them last.
function frame(layer: HTMLElement): Spec[] {
  const out: Spec[] = []
  const corner = { rank: -3 }
  text(out, one(layer, '.home-brand'), corner)
  const chip = one(layer, '.home-eth')
  out.push({ el: chip, kind: 'box', ...corner })
  reads(out, one(chip, '.sec-eth-px'), 'launch-flow', corner)
  for (const el of all(layer, '.home-icon')) out.push({ el, kind: 'box' })
  // the phone's tabs are its way around: built with the stage, not after it
  const tabRank = { rank: one(layer, '.home-tabs') ? 0 : 1 }
  out.push({ el: one(layer, '.home-tabs'), kind: 'box', ...tabRank })
  const tabs = all(layer, '.home-tab')
  text(out, tabs[0], tabRank)
  dups(out, tabs, 1, tabRank)
  out.push({ el: one(layer, '.home-tab-bar'), kind: 'box', after: tabs, ...tabRank })
  text(out, one(layer, '.home-counter'), corner)
  const strip = one(layer, '.home-strip')
  out.push({ el: strip, kind: 'line', loose: true })
  text(out, one(strip, '.home-strip-title'), corner)
  out.push({ el: one(strip, '.home-marquee'), kind: 'paste' })
  out.push({ el: one(layer, '.home-foot'), kind: 'paste', ...corner })
  return out.map((s) => ({ ...s, frame: true }))
}

type Stage = Omit<Plan, 'roots' | 'root' | 'frame'>
interface Ctx {
  phone: boolean
  b1: B1 | null // the first load's request, run by argyro
  pair: 1 | 2 // copies out of the one before (the first load: every agent is busy) or two before (a switch)
}

// 01 Ask: the glass A and its name, the headline, the builder (drawn by argyro, then B1 or the sentence typed), the
// result line, the chips (the first drawn, the others copied out of it and each other), the shelf and its plates. On
// the first load the glass A and its name go first, so B1 has the screen's middle to itself once they are in.
function ask(pane: HTMLElement, x: Ctx): Stage {
  const slots = () => all(pane, '.home-shelf .hero-slot')
  return {
    pieces: () => {
      const out: Spec[] = []
      const lockup = x.b1 ? { rank: -6 } : {}
      out.push({ el: one(pane, '.home-ask .home-glyph'), kind: 'image', ...lockup })
      text(out, one(pane, '.home-ask .home-wordmark'), lockup)
      text(out, one(pane, '.home-h'), HEAD)
      const box = one(pane, '.hero-ask')
      const input = one(pane, '[data-open="input"]')
      const newest = slots().find((s) => s.dataset.newest !== undefined)
      // the box is drawn from its far corner, so the drag ends where the typing starts (quickly: B1 waits on it)
      if (x.b1) {
        out.push({ el: box, kind: 'box', who: ARGYRO, back: true, speed: 1.15 })
        out.push({ el: input, kind: 'b1', who: ARGYRO, b1: x.b1, after: [newest] })
        // the answer, typed as the question goes in (its agent waits there for it)
        text(out, one(pane, '.hero-result > *'), { cps: 110, after: [input], rank: -2, early: true })
      } else {
        out.push({ el: box, kind: 'box', back: true })
        out.push({ el: input, kind: 'input', cps: 85 })
        text(out, one(pane, '.hero-result > *'), { cps: 110 })
      }
      // the copies all come out of the first chip at once, their agents waiting at it
      const chips = all(pane, '.hero-chips .chip')
      button(out, chips[0], { cps: 85 })
      dups(out, chips, chips.length, { early: true })
      button(out, one(pane, '.home-ask .home-row [data-act]'))
      text(out, one(pane, '.home-next'))
      text(out, one(pane, '.home-shelf-label'), { rank: -3 })
      // the shelf's readings land with their glass: the chapter has the most to build
      for (const s of slots()) plate(out, s, { dark: !!x.b1 && s === newest, read: false })
      return out
    },
    keepers: x.phone ? [ARGYRO, 'launch-flow'] : [ARGYRO, 'launch-flow', 'graduation-watch'],
    home: (name) => face(one(pane, name === ARGYRO ? '.home-shelf [data-newest]' : `.home-shelf [data-slug="${name}"]`)),
    plates: slots,
  }
}

// Reading order: the headline is taken first (an agent a line, so its lines are typed at once; its rank outweighs
// the sub's longer chain), then the sub (its longer lines typed a little faster, so it is done soon after the
// headline), then the rest; the buttons' labels are typed once the sub is done, quickly (they are short).
const HEAD = { rank: -5 }
const SUB = { rank: -1, cps: 100 }

// The words column of chapters 02-04: headline, sub, then the two buttons.
function words(out: Spec[], pane: HTMLElement) {
  text(out, one(pane, '.home-text .home-h'), HEAD)
  text(out, one(pane, '.home-text .home-sub'), SUB)
}
const buttons = (out: Spec[], pane: HTMLElement) => {
  const sub = one(pane, '.home-text .home-sub')
  for (const b of all(pane, '.home-text .home-row > *')) button(out, b, { after: [sub], early: true, cps: 100 })
}

// 02 Live tools: the cluster's three plates, each by its own agent, and the words.
function tools(pane: HTMLElement, x: Ctx): Stage {
  const slots = () => all(pane, '.home-cluster .hero-slot')
  return {
    pieces: () => {
      const out: Spec[] = []
      for (const s of slots()) plate(out, s)
      words(out, pane)
      buttons(out, pane)
      return out
    },
    keepers: x.phone ? [ARGYRO, 'launch-check'] : [ARGYRO, 'launch-check', 'top-holders'],
    home: (name) => (name === ARGYRO ? one(pane, '[data-act="primary"]') : face(one(pane, `[data-slug="${name}"]`))),
    plates: slots,
  }
}

// 03 Open source: the file card; its path typed first, the licence drawn and the line count typed; the first rows
// of code typed (graduation-watch takes the first; their agents wait at their lines while the card is drawn) and the rest
// of the window pasted in at once, so the card is never an empty frame; the SHA pasted, the tool's live reading typed
// (its row comes with the card), and the words. Waits for the file to load.
// What fills the card: taken with the headline, its agents waiting at their lines while the card is drawn.
const CARD = { rank: -2, early: true }
function source(pane: HTMLElement, x: Ctx): Stage {
  return {
    wait: () => !!pane.querySelector('.home-file-body .sec-code-row'),
    pieces: () => {
      const out: Spec[] = []
      const file = one(pane, '.home-file')
      out.push({ el: file, kind: 'box' })
      text(out, one(file, '.home-file-path'), { cps: 110, ...CARD })
      out.push({ el: one(file, '.home-file-head .pill'), kind: 'box' })
      text(out, one(file, '.home-file-head .meta'))
      const body = one(file, '.home-file-body')
      all(body, '.sec-code-row').filter((r) => !r.closest('.sec-code-more')).forEach((row, i) => {
        out.push({ el: row, kind: 'type', cps: 110, who: i ? undefined : 'graduation-watch', ...CARD })
      })
      out.push({ el: one(body, '.sec-code-more'), kind: 'paste', ...CARD })
      reads(out, one(file, '.home-file-live'), 'graduation-watch')
      words(out, pane)
      buttons(out, pane)
      return out
    },
    keepers: x.phone ? [ARGYRO, 'graduation-watch'] : [ARGYRO, 'graduation-watch', 'creator-fees'],
    home: (name) => name === ARGYRO ? one(pane, '[data-act="primary"]')
      : name === 'graduation-watch' ? (one(pane, '.home-file-live') ?? one(pane, '.home-file-foot')) : one(pane, '.home-file-head'),
  }
}

// 04 $ARGYRO: the glass A and the ticker, the board (the first row drawn and written, the others copied out of it and
// each other), the holders once the token is out, the words and the chain's live pace.
function token(pane: HTMLElement, x: Ctx): Stage {
  return {
    pieces: () => {
      const out: Spec[] = []
      out.push({ el: one(pane, '.home-token .home-glyph'), kind: 'image' })
      text(out, one(pane, '.home-token .home-wordmark'))
      const rows = all(pane, '.home-soon > li')
      if (rows[0]) {
        out.push({ el: rows[0], kind: 'box' })
        out.push({ el: one(rows[0], '.pill'), kind: 'box' })
        text(out, one(rows[0], '.home-soon-text'), { cps: 120 })
      }
      dups(out, rows, x.pair)
      const holders = one(pane, '.home-token-live')
      out.push({ el: holders, kind: 'box' })
      reads(out, holders, 'top-holders')
      words(out, pane)
      const chain = one(pane, '.home-chain')
      text(out, chain)
      reads(out, chain, 'chain-pulse')
      buttons(out, pane)
      return out
    },
    keepers: x.phone ? [ARGYRO, 'chain-pulse'] : [ARGYRO, 'chain-pulse', 'top-holders'],
    home: (name) => name === ARGYRO ? one(pane, '[data-act="primary"]')
      : name === 'chain-pulse' ? one(pane, '.home-chain') : (one(pane, '.home-token-live') ?? one(pane, '.home-soon')),
  }
}

const STAGES = [ask, tools, source, token]

// Chapter i's plan. first: the first load, which builds the frame too (and, on chapter 01, runs B1 when given).
export function homePlan(i: number, layer: HTMLElement, pane: HTMLElement, o: { phone: boolean; first: boolean; b1?: B1 | null }): Plan {
  const stage = STAGES[i](pane, { phone: o.phone, b1: (o.first && o.b1) || null, pair: o.first ? 1 : 2 })
  const top = layer.querySelector<HTMLElement>('.home-top')
  return { ...stage, frame: o.first ? frame(layer) : undefined, root: pane, roots: top ? [pane, top] : [pane] }
}

// An explore page's head: the title typed line by line, the lead, the facts (the first drawn, the others copied out
// of it and each other), the two buttons and the note. No keepers there.
export function headPlan(head: HTMLElement): Plan {
  return {
    pieces: () => {
      const out: Spec[] = []
      for (const line of all(head, '.ex-h1-line')) text(out, line)
      text(out, one(head, '.ex-lead'))
      const facts = all(head, '.ex-fact')
      out.push({ el: facts[0], kind: 'box' })
      dups(out, facts)
      for (const b of all(head, '.ex-actions > *')) button(out, b)
      text(out, one(head, '.ex-note'))
      return out
    },
    keepers: [],
    home: () => null,
    roots: [],
  }
}
