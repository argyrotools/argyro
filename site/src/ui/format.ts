// Number, money and time formatting for every number on the site.
// Negative numbers use the real minus sign (U+2212). Times are always UTC. Render numbers inside .num.

import { CADENCE } from '../content/copy.ts'
import type { Dir } from '../contracts.ts'

const MINUS = '−'
const sign = (n: number, signed: boolean) => (n < 0 ? MINUS : signed && n > 0 ? '+' : '')

// Fill a copy template: fill('{name} is live.', { name: 'Book depth' }).
export const fill = (template: string, vars: Record<string, string | number>) =>
  template.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m))

export const dirOf = (n: number, flatWithin = 0): Dir => (n > flatWithin ? 'up' : n < -flatWithin ? 'down' : 'flat')

// 1234.5 -> '1,234.5'. Fixed decimals.
export function fmtNum(n: number, decimals = 0, signed = false): string {
  const s = Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
  return sign(n, signed) + s
}

// Compact dollars: $812, $12.4k, $1.27M, $3.1B. signed adds + on gains.
export function fmtUsd(n: number, signed = false): string {
  const a = Math.abs(n)
  const body =
    a >= 1e9 ? (a / 1e9).toFixed(2) + 'B'
    : a >= 1e6 ? (a / 1e6).toFixed(2) + 'M'
    : a >= 1e4 ? (a / 1e3).toFixed(1) + 'k'
    : a >= 1e3 ? (a / 1e3).toFixed(2) + 'k'
    : a >= 1 ? a.toFixed(0)
    : a.toPrecision(2)
  return sign(n, signed) + '$' + body
}

// Prices: enough digits to see a move, never more. 46469 -> '46,469', 58.605 -> '58.61', 0.00000247 -> '0.00000247'.
export function fmtPrice(n: number): string {
  const a = Math.abs(n)
  if (a >= 1000) return fmtNum(n, 0)
  if (a >= 1) return fmtNum(n, a >= 10 ? 2 : 3)
  if (a === 0) return '0'
  return sign(n, false) + a.toPrecision(3).replace(/(\.\d*?)0+$/, '$1')
}

// 12.34 -> '12.3%'. Input is already a percent.
export const fmtPct = (n: number, decimals = 1, signed = false) => sign(n, signed) + Math.abs(n).toFixed(decimals) + '%'

// Basis points, signed: '−5.8 bps'.
export const fmtBps = (n: number) => sign(n, true) + Math.abs(n).toFixed(1) + ' bps'

const pad = (n: number) => String(n).padStart(2, '0')

// '08:14:07' (UTC). withSeconds = false -> '08:14'.
export function fmtUtc(ms: number, withSeconds = true): string {
  const d = new Date(ms)
  const hm = pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes())
  return withSeconds ? hm + ':' + pad(d.getUTCSeconds()) : hm
}

// '2026-12-11 08:14' (UTC).
export const fmtUtcDate = (ms: number) => new Date(ms).toISOString().slice(0, 16).replace('T', ' ')

// Age of a reading: '4 s', '3 min', '2 h', '5 d'.
export function fmtAge(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000))
  if (s < 60) return s + ' s'
  if (s < 3600) return Math.round(s / 60) + ' min'
  if (s < 86400) return Math.round(s / 3600) + ' h'
  return Math.round(s / 86400) + ' d'
}

// cadenceMs -> 'every 5 s', 'every 5 min', 'every second', 'on every trade'.
export function fmtCadence(ms: number): string {
  if (ms <= 0) return CADENCE.message
  if (ms < 1500) return CADENCE.second
  if (ms < 60_000) return fill(CADENCE.seconds, { n: Math.round(ms / 1000) })
  if (ms < 90_000) return CADENCE.minute
  if (ms < 3_600_000) return fill(CADENCE.minutes, { n: Math.round(ms / 60_000) })
  return CADENCE.hour
}

// '0xd1fc…39f5'
export const shortAddr = (a: string) => (a.length > 12 ? a.slice(0, 6) + '…' + a.slice(-4) : a)

export const isAddress = (s: string) => /^0x[0-9a-fA-F]{40}$/.test(s.trim())
