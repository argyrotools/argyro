import type { Dir, Reading, ToolDef, ToolEvent, ToolMeta } from '../contracts.ts'
import { HttpError } from '../data/launchpad.ts'
import { LAUNCH_API } from '../data/sources.ts'
import { closestToGraduating, hooks } from './lib.ts'

// Runs a built tool (one written from someone's sentence) in a sandbox: an opaque-origin iframe (public/sandbox.html)
// starts a worker with no network, no DOM and no wallet, and the worker reaches data only through this page's kit
// over a MessagePort. To the runtime a sandboxed tool is an ordinary ToolDef, so the wrapped kit (declared calls
// only), the run log, the stale clock and the readouts all work unchanged. Everything the worker sends back is
// copied field by field, capped, and stripped of links and images this page did not hand it.

// Production serves the sandbox page from a site of its own (VITE_SANDBOX_URL, set by scripts/release.mjs), so a built
// tool shares no origin with this page even if the sandbox attribute ever failed. Dev uses the copy in public/.
const SANDBOX_URL: string = import.meta.env?.VITE_SANDBOX_URL ?? '/sandbox.html'
const MAX_SETS_PER_SEC = 4

const SAFE_HREF = /^(\/t\/[a-z0-9-]+(\?token=0x[0-9a-f]{40})?|https:\/\/robinhoodchain\.blockscout\.com\/(tx|address|token)\/0x[0-9a-f]+)$/i
const COIN_LOGO = /^\/logos\/coins\/[A-Za-z0-9]+\.webp$/

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '')
const num = (v: unknown) => (typeof v === 'number' ? v : NaN)
const dir = (v: unknown): Dir | undefined => (v === 'up' || v === 'down' || v === 'flat' ? v : undefined)
const list = <T,>(v: unknown, max: number, f: (x: Record<string, unknown>) => T): T[] | undefined =>
  Array.isArray(v) ? v.slice(0, max).map((x) => f((x ?? {}) as Record<string, unknown>)) : undefined

// Images a tool may show: coin logos the site hosts, and launch images that came in through this run's kit.
function cleaner(images: Set<string>) {
  const href = (v: unknown) => (typeof v === 'string' && SAFE_HREF.test(v) ? v : undefined)
  const logo = (v: unknown) => (typeof v === 'string' && (COIN_LOGO.test(v) || images.has(v)) ? v : undefined)
  const subject = (v: unknown) => {
    if (!v || typeof v !== 'object') return undefined
    const s = v as Record<string, unknown>
    const address = typeof s.address === 'string' && /^0x[0-9a-fA-F]{40}$/.test(s.address) ? s.address : undefined
    return { symbol: str(s.symbol, 24), logo: logo(s.logo), address }
  }

  const reading = (v: unknown): Reading | undefined => {
    if (!v || typeof v !== 'object') return undefined
    const r = v as Record<string, unknown>
    const ring = r.ring as Record<string, unknown> | undefined
    const second = ring?.second as Record<string, unknown> | undefined
    const band = r.band as Record<string, unknown> | undefined
    return {
      at: num(r.at),
      value: str(r.value, 40),
      dir: dir(r.dir),
      label: str(r.label, 40),
      unit: r.unit === undefined ? undefined : str(r.unit, 16),
      answer: str(r.answer, 160),
      subject: subject(r.subject),
      stats: list(r.stats, 4, (s) => ({ label: str(s.label, 32), value: str(s.value, 32), dir: dir(s.dir) })),
      series: list(r.series, 5_000, (p) => ({ t: num(p.t), v: num(p.v) })),
      zero: r.zero === true,
      ring: ring ? { value: num(ring.value), max: num(ring.max), second: second ? { value: num(second.value), max: num(second.max) } : undefined } : undefined,
      bars: list(r.bars, 24, (b) => ({ label: str(b.label, 32), value: num(b.value), display: str(b.display, 24), logo: logo(b.logo), dir: dir(b.dir), href: href(b.href) })),
      stack: list(r.stack, 12, (s) => ({ label: str(s.label, 24), pct: num(s.pct) })),
      band: band ? { left: num(band.left), right: num(band.right), leftLabel: str(band.leftLabel, 24), rightLabel: str(band.rightLabel, 24) } : undefined,
      columns: list(r.columns, 8, (c) => str(c, 32)),
      rows: list(r.rows, 60, (row) => ({
        cells: list(row.cells, 8, (c) => str(c, 64)) ?? [],
        dir: dir(row.dir),
        href: href(row.href),
        dim: row.dim === true,
        logo: logo((row as { logo?: unknown }).logo),
      })),
    }
  }

  const event = (v: unknown): Omit<ToolEvent, 'slug'> | undefined => {
    if (!v || typeof v !== 'object') return undefined
    const e = v as Record<string, unknown>
    const kinds = ['print', 'launch', 'graduation', 'flip', 'flow', 'extreme'] as const
    const kind = kinds.find((k) => k === e.kind)
    if (!kind || typeof e.id !== 'string' || !e.text) return undefined
    return { id: str(e.id, 120), kind, at: num(e.at), text: str(e.text, 90), value: e.value === undefined ? undefined : str(e.value, 24), dir: dir(e.dir), subject: subject(e.subject), href: href(e.href) }
  }
  return { reading, event }
}

// Launch cards carry imageUrl; remember them so a tool can show the images its own data gave it.
function collectImages(data: unknown, into: Set<string>, depth = 0) {
  if (depth > 4 || !data || typeof data !== 'object') return
  if (Array.isArray(data)) {
    for (const x of data.slice(0, 500)) collectImages(x, into, depth + 1)
    return
  }
  const o = data as Record<string, unknown>
  if (typeof o.imageUrl === 'string' && (/^https:\/\//.test(o.imageUrl) || o.imageUrl.startsWith(LAUNCH_API + '/logo/'))) into.add(o.imageUrl)
  for (const v of Object.values(o)) if (v && typeof v === 'object') collectImages(v, into, depth + 1)
}

type FromWorker =
  | { t: 'call'; id: number; kind: 'rpc' | 'get' | 'pool'; args: unknown[] }
  | { t: 'set'; reading: unknown }
  | { t: 'emit'; event: unknown }
  | { t: 'log'; stage: unknown; text: unknown; ms?: unknown }
  | { t: 'error'; message: unknown }

// A built tool: its metadata from the server, and its bundle (this file's worker runtime plus the tool, one script).
export function sandboxedTool(meta: ToolMeta, code: string): ToolDef {
  return {
    ...meta,
    defaultInput: meta.needs === 'token' ? (kit) => closestToGraduating(kit) : undefined,
    run(ctx, set) {
      const images = new Set<string>()
      const clean = cleaner(images)
      const frame = document.createElement('iframe')
      frame.setAttribute('sandbox', 'allow-scripts')
      frame.setAttribute('aria-hidden', 'true')
      frame.tabIndex = -1
      frame.hidden = true
      frame.src = SANDBOX_URL
      const { port1: port, port2 } = new MessageChannel()
      let sets: number[] = []
      const visible = () => document.visibilityState !== 'hidden'
      const onVis = () => port.postMessage({ t: 'vis', visible: visible() })

      port.onmessage = (e: MessageEvent<FromWorker>) => {
        const m = e.data
        if (!m || typeof m !== 'object' || ctx.signal.aborted) return
        if (m.t === 'call') {
          const a = Array.isArray(m.args) ? m.args : []
          const kit = ctx.kit
          const p: Promise<unknown> =
            m.kind === 'rpc' ? kit.robinhood.rpc(String(a[0]), Array.isArray(a[1]) ? a[1] : [], a[2] as number | undefined)
            : m.kind === 'get' ? kit.launches.get(String(a[0]), a[1] as number | undefined)
            : m.kind === 'pool' ? kit.pools.get(String(a[0]), a[1] as number | undefined)
            : Promise.reject(new Error('unknown call'))
          p.then(
            (data) => {
              if (m.kind === 'get') collectImages(data, images)
              port.postMessage({ t: 'res', id: m.id, ok: true, data })
            },
            (err: unknown) => {
              const status = err instanceof HttpError ? err.status : undefined
              // The tool's poll() stops on a 404 inside its worker, where the page's hooks cannot hear it: a 404 on the
              // token this run was given shows "No launch at that address", as it does for the seed tools.
              if (m.kind === 'get' && status === 404 && ctx.input && String(a[0]).toLowerCase().includes(ctx.input.toLowerCase())) hooks.get(ctx)?.notFound()
              port.postMessage({ t: 'res', id: m.id, ok: false, error: { message: String((err as Error)?.message ?? err), status } })
            },
          )
        } else if (m.t === 'set') {
          const now = Date.now()
          sets = sets.filter((t) => now - t < 1_000)
          if (sets.length >= MAX_SETS_PER_SEC) return
          sets.push(now)
          const r = clean.reading(m.reading)
          if (r) set(r)
        } else if (m.t === 'emit') {
          const ev = clean.event(m.event)
          if (ev) ctx.emit(ev)
        } else if (m.t === 'log') {
          const stages = ['reading', 'data', 'writing', 'testing', 'live'] as const
          const stage = stages.find((s) => s === m.stage)
          if (stage) ctx.log(stage, str(m.text, 160), typeof m.ms === 'number' ? m.ms : undefined)
        } else if (m.t === 'error') {
          ctx.log('live', 'failed: ' + str(m.message, 160))
        }
      }

      frame.addEventListener('load', () => {
        frame.contentWindow?.postMessage({ type: 'argyro:start', code }, '*', [port2])
        port.postMessage({ t: 'start', input: ctx.input, visible: visible() })
      }, { once: true })
      document.addEventListener('visibilitychange', onVis)
      document.body.append(frame)

      return () => {
        document.removeEventListener('visibilitychange', onVis)
        try {
          port.postMessage({ t: 'stop' })
        } catch {
          // already closed
        }
        port.close()
        frame.remove()
      }
    },
  }
}
