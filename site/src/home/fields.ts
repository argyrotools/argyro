import type { FieldLayout } from '../hero/PlateField.tsx'

// Plate layouts for the home, drawn by the hero's PlateField (plane px; each stage is scaled to its box's width).
// Every plate is a real tool on real data. Sizes, gaps and thicknesses vary so no group reads as a keyboard.
const s = (x: number, y: number, w: number, h: number, t: number, row: number) => ({ x, y, w, h, t, row })

// The backdrop behind the four chapters, in frame px: a far row receding under the top bar and a near row standing on
// the floor above the strip, the middle left clear for the stage. Each is a stage wider than any desk frame, kept at
// one scale (`cover` on its band) and centred, so the clearing holds at every width. Five far plates and four larger
// near ones fill the width; `tools` is what they carry on chapter 01, and the home swaps a plate for a tool the stage
// is not showing whenever the stage shows its tool (backdrop() below), so no tool shows twice on one screen. One plate
// in each row glows, half lit.
export const BACK_FAR: FieldLayout = {
  name: 'desk',
  stage: { w: 1800, h: 330, persp: 1400, originY: '30%', cover: true },
  plane: { left: -100, top: -400, width: 2000, height: 900, tilt: 60 },
  rows: [{ opacity: 1, depth: 0.6 }],
  slots: [s(10, 34, 350, 200, 10, 0), s(430, 8, 330, 214, 13, 0), s(800, 40, 366, 196, 9, 0), s(1236, 14, 340, 210, 12, 0),
    s(1614, 30, 376, 204, 11, 0)],
  newest: 2,
  far: 0,
  tools: ['swap-cost', 'big-prints', 'chain-pulse', 'creator-fees', 'launch-check'],
  lift: 0,
  slide: 0,
  glow: 2,
}

export const BACK_NEAR: FieldLayout = {
  name: 'desk',
  stage: { w: 1800, h: 240, persp: 1400, originY: '-60%', cover: true },
  plane: { left: -100, top: -760, width: 2000, height: 1000, tilt: 50 },
  rows: [{ opacity: 0.8, depth: 0.25 }],
  slots: [s(150, 764, 380, 126, 13, 0), s(562, 772, 344, 120, 11, 0), s(944, 760, 414, 128, 14, 0), s(1398, 768, 418, 124, 15, 0)],
  newest: 1,
  far: 0,
  tools: ['eth-flow', 'top-holders', 'eth-price', 'eth-depth'],
  lift: 0,
  slide: 0,
  glow: 1,
}

// The backdrop's tools beside a stage that shows `stage`: a plate keeps its tool unless the stage now shows it; then it
// takes a tool shown nowhere on the screen (the twelve tools fill the stage's three plates and the nine here exactly).
export function backdrop(rows: string[][], stage: string[], all: string[]): string[][] {
  const keep = rows.map((row) => row.map((t) => (stage.includes(t) ? '' : t)))
  const spare = all.filter((t) => !stage.includes(t) && !keep.some((row) => row.includes(t)))
  return keep.map((row) => row.map((t) => t || spare.shift() || ''))
}

// Chapter 01, desktop: "Live on the shelf", three plates in a column; a new tool lands in the top slot, lit.
export const LIST: FieldLayout = {
  name: 'tab',
  stage: { w: 300, h: 530, persp: 1400, originY: '35%' },
  plane: { left: 0, top: 0, width: 300, height: 530, tilt: 12 },
  rows: [{ opacity: 1, depth: 0 }],
  slots: [s(8, 6, 284, 170, 16, 0), s(8, 196, 284, 156, 12, 0), s(8, 372, 284, 150, 11, 0)],
  newest: 0,
  far: 2,
  tools: ['launch-race', 'graduation-watch', 'launch-flow'],
  lift: 0,
  slide: -40,
}

// Chapter 01, phone: one row of three small plates whose names fit their faces.
export const ROW: FieldLayout = {
  name: 'phone',
  stage: { w: 390, h: 132, persp: 900, originY: '30%' },
  plane: { left: 0, top: 0, width: 390, height: 132, tilt: 18 },
  rows: [{ opacity: 1, depth: 0 }],
  slots: [s(12, 10, 126, 110, 10, 0), s(146, 14, 116, 104, 9, 0), s(270, 14, 108, 104, 8, 0)],
  newest: 0,
  far: 2,
  tools: ['launch-race', 'launch-flow', 'top-holders'],
  lift: 0,
  slide: -24,
}

// Chapter 02: a cluster of three live plates, the chapter's lockup.
export const CLUSTER: FieldLayout = {
  name: 'tab',
  stage: { w: 520, h: 470, persp: 1300, originY: '25%' },
  plane: { left: -40, top: -40, width: 600, height: 540, tilt: 30 },
  rows: [{ opacity: 0.86, depth: 0.45 }, { opacity: 1, depth: 0 }],
  slots: [s(170, 40, 300, 178, 12, 0), s(30, 262, 280, 214, 16, 1), s(334, 280, 236, 196, 11, 1)],
  newest: 1,
  far: 0,
  tools: ['creator-fees', 'launch-check', 'top-holders'],
  lift: 0,
  slide: 0,
}

export const CLUSTER_PHONE: FieldLayout = {
  name: 'phone',
  stage: { w: 390, h: 210, persp: 900, originY: '25%' },
  plane: { left: 0, top: 0, width: 390, height: 210, tilt: 26 },
  rows: [{ opacity: 0.86, depth: 0.45 }, { opacity: 1, depth: 0 }],
  slots: [s(118, 6, 160, 96, 9, 0), s(14, 112, 172, 96, 11, 1), s(200, 114, 176, 94, 10, 1)],
  newest: 1,
  far: 0,
  tools: ['creator-fees', 'launch-check', 'top-holders'],
  lift: 0,
  slide: 0,
}
