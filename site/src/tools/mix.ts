import type { Reading } from '../contracts.ts'

const lerp = (a: number, b: number, k: number) => a + (b - a) * k

// The reading k of the way from a to b, so a new value eases in instead of jumping: series points by time (a new
// last point slides out from the old one; a batch of new points, a backfill, lands at once), bars by label (a new
// bar grows from 0), stack by place, ring and band by value. Labels and text are b's.
export function mix(a: Reading, b: Reading, k: number): Reading {
  const out = { ...b }
  if (a.series?.length && b.series?.length) {
    const was = new Map(a.series.map((q) => [q.t, q.v]))
    const end = a.series[a.series.length - 1]
    if (b.series.filter((q) => q.t > end.t).length <= 3) {
      out.series = b.series.map((q) =>
        q.t > end.t ? { t: lerp(end.t, q.t, k), v: lerp(end.v, q.v, k) } : { t: q.t, v: lerp(was.get(q.t) ?? q.v, q.v, k) })
    }
  }
  if (a.bars && b.bars) {
    const was = new Map(a.bars.map((x) => [x.label, x.value]))
    out.bars = b.bars.map((x) => ({ ...x, value: lerp(was.get(x.label) ?? 0, x.value, k) }))
  }
  if (a.stack && b.stack?.length === a.stack.length) out.stack = b.stack.map((x, i) => ({ ...x, pct: lerp(a.stack![i].pct, x.pct, k) }))
  if (a.ring && b.ring) {
    const [r, q] = [a.ring, b.ring]
    out.ring = {
      value: lerp(r.value, q.value, k),
      max: lerp(r.max, q.max, k),
      second: r.second && q.second ? { value: lerp(r.second.value, q.second.value, k), max: lerp(r.second.max, q.second.max, k) } : q.second,
    }
  }
  if (a.band && b.band) out.band = { ...b.band, left: lerp(a.band.left, b.band.left, k), right: lerp(a.band.right, b.band.right, k) }
  return out
}
