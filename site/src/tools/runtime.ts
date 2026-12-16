import { useCallback, useEffect, useSyncExternalStore } from 'react'
import { TOOL_PAGE, TRACE } from '../content/copy.ts'
import type { BuildStage, DataCall, DataKit, Reading, RunLogLine, SourceId, ToolContext, ToolDef, ToolState } from '../contracts.ts'
import { rpc } from '../data/robinhood.ts'
import { HttpError, launchpad } from '../data/launchpad.ts'
import { fill, fmtCadence, fmtNum, fmtUtc } from '../ui/format.ts'
import { pushEvent } from './feed.ts'
import { hooks, sleep } from './lib.ts'
import { builtSource } from './built.ts'
import { getTool } from './registry.ts'

// Runs tools through the data kit. One live run per slug + input for the whole page, shared by every component that
// shows it (plate, shelf row, trace, tool page), stopped 2 s after the last one leaves.
//
// The kit a tool gets is wrapped for that run: every call is matched against the tool's declared calls. A declared
// call goes through and its first answer is logged with its time; anything else is blocked and logged as a failed
// check. Run log lines, by stage:
//   reading  the tool's sentence
//   writing  '<file>, version <v>'
//   data     '<declared call>. First answer in <ms> ms.' (ms also in the line's ms field)
//   testing  TRACE.checks lines; a failed check starts with 'failed: ' (a blocked call: 'failed: blocked …')
//   live     the first reading ('<value>, <label>'), each live event, stale / error lines, a heartbeat each minute

export interface UseToolOptions {
  input?: string // token address for 'needs: token' tools; omitted = the tool's defaultInput
  enabled?: boolean // false = do not run (off-screen plate); keeps the last state
}

// ToolState.error is the failing source's name ('Robinhood Chain'), or this when the token is not a launch shown here.
export const NOT_FOUND = 'not-found'

const LINGER_MS = 2_000
const LOG_CAP = 200
const BEAT_MS = 60_000
const BACKOFF = [1_000, 2_000, 4_000, 8_000, 30_000]

interface Run {
  def: ToolDef
  input?: string
  state: ToolState
  log: RunLogLine[]
  listeners: Set<() => void>
  logListeners: Set<() => void>
  views: number
  linger?: ReturnType<typeof setTimeout>
  ctrl?: AbortController
  stops: (() => void)[]
  lastSet: number
  beatAt: number
  errAt: number
  answered: Set<DataCall>
  blocked: Set<string>
  hidden?: number
  tested: boolean
  badNumbers: boolean
}

const runs = new Map<string, Run>()
const idle = new Map<string, ToolState>()
const staleAfter = (def: ToolDef) => Math.max(15_000, 3 * def.cadenceMs)

function getRun(slug: string, input?: string): Run | undefined {
  const def = getTool(slug)
  if (!def) return undefined
  const addr = input?.trim().toLowerCase() || undefined
  const key = slug + '|' + (addr ?? '')
  let run = runs.get(key)
  if (!run) {
    run = {
      def, input: addr, state: { slug, status: 'standby', input: addr, startedAt: Date.now(), ticks: 0 },
      log: [], listeners: new Set(), logListeners: new Set(), views: 0, stops: [],
      lastSet: 0, beatAt: 0, errAt: 0, answered: new Set(), blocked: new Set(), tested: false, badNumbers: false,
    }
    runs.set(key, run)
  }
  return run
}

function update(run: Run, patch: Partial<ToolState>) {
  run.state = { ...run.state, ...patch }
  for (const fn of run.listeners) fn()
}

function addLog(run: Run, stage: BuildStage, text: string, ms?: number) {
  const line: RunLogLine = ms === undefined ? { at: Date.now(), stage, text } : { at: Date.now(), stage, text, ms: Math.round(ms) }
  run.log = run.log.length >= LOG_CAP ? [...run.log.slice(1 - LOG_CAP), line] : [...run.log, line]
  for (const fn of run.logListeners) fn()
}

const beat = (run: Run, at: number) =>
  fill(TRACE.detail.live, { cadence: fmtCadence(run.def.cadenceMs), time: fmtUtc(at), ticks: fmtNum(run.state.ticks) })

function acquire(run: Run) {
  run.views++
  clearTimeout(run.linger)
  if (!run.ctrl) start(run)
}

function release(run: Run) {
  if (--run.views > 0) return
  clearTimeout(run.linger)
  run.linger = setTimeout(() => {
    if (run.views > 0) return
    run.ctrl?.abort()
    run.ctrl = undefined
    for (const stop of run.stops.splice(0)) {
      try {
        stop()
      } catch (err) {
        console.error(err)
      }
    }
  }, LINGER_MS)
}

// Every number a reading carries must be a real one.
function finite(r: Reading) {
  const nums = [
    r.at,
    ...(r.series ?? []).flatMap((p) => [p.t, p.v]),
    ...(r.bars ?? []).map((b) => b.value),
    ...(r.stack ?? []).map((s) => s.pct),
    ...(r.ring ? [r.ring.value, r.ring.max, r.ring.second?.value ?? 0, r.ring.second?.max ?? 1] : []),
    ...(r.band ? [r.band.left, r.band.right] : []),
  ]
  const texts = [r.value, r.answer, ...(r.stats ?? []).map((s) => s.value)]
  return nums.every(Number.isFinite) && !texts.some((t) => /NaN|Infinity|undefined/.test(t))
}

function start(run: Run) {
  const ctrl = new AbortController()
  const { signal } = ctrl
  const { def } = run
  const startedAt = Date.now()
  run.ctrl = ctrl
  run.log = []
  run.tested = false
  run.badNumbers = false
  run.hidden = undefined
  run.answered.clear()
  run.blocked.clear()
  run.beatAt = startedAt
  const old = run.state.reading
  update(run, { startedAt, ticks: 0, status: !old ? 'standby' : startedAt - run.lastSet > staleAfter(def) ? 'stale' : 'live' })
  addLog(run, 'reading', '“' + def.ask + '”')
  const by = def.author === 'house' ? 'written by the Argyro team' : def.author === '0x0' ? 'built from a sentence' : 'built by ' + def.author
  addLog(run, 'writing', `loaded ${def.file}, version ${def.version}, ${by}`)
  ticker ??= setInterval(tick, 1_000)

  const kit = wrapKit(run, signal)
  const set = (r: Reading) => {
    if (signal.aborted) return
    if (!finite(r)) {
      if (!run.badNumbers) addLog(run, 'testing', 'failed: ' + TRACE.checks.finite)
      run.badNumbers = true
      return
    }
    const now = Date.now()
    if (!run.tested) {
      run.tested = true
      const secs = (now - startedAt) / 1000 // a value the page already held arrives at once: "0.0 s" would read as fake
      addLog(run, 'testing', fill(TRACE.checks.firstValue, { s: secs < 0.1 ? 'under 0.1' : fmtNum(secs, 1) }))
      addLog(run, 'testing', (run.blocked.size ? 'failed: ' : '') + TRACE.checks.kitOnly)
      addLog(run, 'testing', (run.badNumbers ? 'failed: ' : '') + TRACE.checks.finite)
      if (run.hidden !== undefined) addLog(run, 'testing', TRACE.checks.hidden + (run.hidden ? ` (${run.hidden})` : ''))
      addLog(run, 'live', `${r.value}, ${r.label}`)
    } else if (run.state.status !== 'live') {
      addLog(run, 'live', beat(run, r.at))
    }
    run.lastSet = now
    update(run, { status: 'live', reading: r, error: undefined, ticks: run.state.ticks + 1 })
  }

  const begin = (input?: string) => {
    if (signal.aborted) return
    const ctx: ToolContext = {
      kit,
      input,
      signal,
      emit: (e) => {
        if (signal.aborted) return
        pushEvent({ ...e, slug: def.slug })
        if (e.at >= startedAt) addLog(run, 'live', e.text)
      },
      log: (stage, text, ms) => {
        if (!signal.aborted) addLog(run, stage, text, ms)
      },
    }
    hooks.set(ctx, {
      hidden: (n) => {
        run.hidden = Math.max(run.hidden ?? 0, n) // the most one pass dropped
      },
      notFound: () => {
        if (!signal.aborted) update(run, { status: 'error', error: NOT_FOUND })
      },
    })
    try {
      run.stops.push(def.run(ctx, set))
    } catch (err) {
      console.error(err)
      update(run, { status: 'error', error: TOOL_PAGE.sources[def.sources[0]] })
    }
  }

  if (def.needs !== 'token' || run.input) begin(run.input)
  else if (def.defaultInput) {
    const pick = def.defaultInput
    void (async () => {
      for (let fails = 0; !signal.aborted; fails++) {
        try {
          const { address } = await pick(kit, signal)
          if (signal.aborted) return
          update(run, { input: address })
          begin(address)
          return
        } catch {
          await sleep(BACKOFF[Math.min(fails, BACKOFF.length - 1)], signal)
        }
      }
    })()
  }
}

// A declared launch API call matches on its path ({x} is one segment) and on its fixed query values; limit, page,
// ranges and blanks are free.
function pathMatches(call: string, path: string) {
  const [want = '', wantQuery = ''] = (call.split(/\s+/)[1] ?? '').split('?')
  const [got = '', gotQuery = ''] = path.split('?')
  const re = new RegExp('^' + want.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{\w+\}/g, '[^/?]+') + '$')
  if (!re.test(got)) return false
  const have = new URLSearchParams(gotQuery)
  for (const [k, v] of new URLSearchParams(wantQuery)) {
    if (k === 'limit' || k === 'page' || k === 'before' || !v || v.includes('..') || v.includes('{')) continue
    if (have.get(k) !== v) return false
  }
  return true
}

function wrapKit(run: Run, signal: AbortSignal): DataKit {
  const find = (source: SourceId, ok: (words: string[], call: DataCall) => boolean) =>
    run.def.calls.find((c) => c.source === source && ok(c.call.split(/\s+/), c))

  const answered = (c: DataCall, ms: number) => {
    if (run.answered.has(c) || signal.aborted) return
    run.answered.add(c)
    addLog(run, 'data', `${c.call}. First answer in ${fmtNum(ms)} ms.`, ms)
  }

  const failed = (source: SourceId, err: unknown) => {
    if (signal.aborted || (err instanceof HttpError && err.status === 404)) return // 404: the tool says not found
    const now = Date.now()
    if (now - run.errAt > 30_000) {
      run.errAt = now
      addLog(run, 'live', fill(TOOL_PAGE.error, { source: TOOL_PAGE.sources[source] }))
    }
    if (!run.state.reading && run.state.status !== 'error') update(run, { status: 'error', error: TOOL_PAGE.sources[source] })
  }

  const track = <T,>(c: DataCall, p: Promise<T>): Promise<T> => {
    const t0 = performance.now()
    return p.then(
      (v) => {
        answered(c, performance.now() - t0)
        return v
      },
      (err: unknown) => {
        failed(c.source, err)
        throw err
      },
    )
  }

  const blocked = (source: SourceId, what: string): Promise<never> => {
    if (!run.blocked.has(what) && !signal.aborted) {
      run.blocked.add(what)
      addLog(run, 'testing', `failed: blocked ${TOOL_PAGE.sources[source]} ${what}`)
    }
    return Promise.reject(new Error('blocked: ' + what))
  }

  // Both indexer sources answer GETs from the same API; each tool may only reach the routes it declared under each.
  const getter = (source: 'launches' | 'pools') =>
    ((path: string, ttlMs?: number) => {
      const c = find(source, (_, call) => pathMatches(call.call, path))
      return c ? track(c, launchpad(path, ttlMs)) : blocked(source, path.split('?')[0])
    }) as typeof launchpad

  return {
    robinhood: {
      rpc: ((method: string, params?: unknown[], ttlMs?: number) => {
        const c = find('robinhood', (w) => w[0] === method)
        return c ? track(c, rpc(method, params, ttlMs)) : blocked('robinhood', method)
      }) as typeof rpc,
    },
    launches: { get: getter('launches') },
    pools: { get: getter('pools') },
  }
}

// One clock for every run: marks a quiet reading stale (3x its cadence, min 15 s) and writes the minute heartbeat.
// It skips while the tab is hidden, and gives every run a fresh start when the tab comes back.
let ticker: ReturnType<typeof setInterval> | undefined
let hiddenAt = 0
let resumedAt = 0

function tick() {
  const now = Date.now()
  if (document.visibilityState === 'hidden') {
    hiddenAt ||= now
    return
  }
  if (hiddenAt) {
    resumedAt = now
    hiddenAt = 0
  }
  let active = 0
  for (const run of runs.values()) {
    if (!run.ctrl) continue
    active++
    const r = run.state.reading
    if (!r || run.state.status !== 'live') continue
    if (now - Math.max(run.lastSet, resumedAt) > staleAfter(run.def)) {
      update(run, { status: 'stale' })
      addLog(run, 'live', fill(TOOL_PAGE.stale, { s: Math.round((now - run.lastSet) / 1000), time: fmtUtc(r.at) }))
    } else if (now - run.beatAt >= BEAT_MS) {
      run.beatAt = now
      addLog(run, 'live', beat(run, r.at))
    }
  }
  if (!active) {
    clearInterval(ticker)
    ticker = undefined
  }
}

const idleState = (slug: string) => {
  let s = idle.get(slug)
  if (!s) idle.set(slug, (s = { slug, status: 'standby', startedAt: Date.now(), ticks: 0 }))
  return s
}

export function useTool(slug: string, opts: UseToolOptions = {}): ToolState {
  const { input, enabled = true } = opts
  const run = getRun(slug, input)
  const subscribe = useCallback(
    (fn: () => void) => {
      if (!run || !enabled) return () => {}
      run.listeners.add(fn)
      acquire(run)
      return () => {
        run.listeners.delete(fn)
        release(run)
      }
    },
    [run, enabled],
  )
  return useSyncExternalStore(subscribe, () => run?.state ?? idleState(slug))
}

const NO_LOG: RunLogLine[] = []

// The run log of the live run for slug (stages reading..live with real timings), oldest first. Token tools: pass the
// same input as useTool.
export function useRunLog(slug: string, input?: string): RunLogLine[] {
  const run = getRun(slug, input)
  const subscribe = useCallback(
    (fn: () => void) => {
      if (!run) return () => {}
      run.logListeners.add(fn)
      return () => {
        run.logListeners.delete(fn)
      }
    },
    [run],
  )
  return useSyncExternalStore(subscribe, () => run?.log ?? NO_LOG)
}

// Keeps these tools running while the component is mounted, without reading them (the feed needs their events).
export function useKeepRunning(slugs: readonly string[]) {
  const key = slugs.join(',')
  useEffect(() => {
    const list = key.split(',').flatMap((s) => getRun(s) ?? [])
    list.forEach(acquire)
    return () => {
      list.forEach(release)
    }
  }, [key])
}

const sources = import.meta.glob('./seed/*.ts', { query: '?raw', import: 'default' }) as Record<string, () => Promise<string>>

// The tool file's source text (Vite ?raw import), for the build trace and the tool page.
export async function toolSource(slug: string): Promise<string> {
  const load = sources[`./seed/${slug}.ts`]
  return load ? load() : (builtSource(slug) ?? '')
}
