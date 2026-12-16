// Runs one tool file against the live data kit the way the site's runtime does (src/tools/runtime.ts): every call
// matched against the declared calls, every reading checked. Prints a JSON report and exits.
// node run.mjs <tool.ts> [--secs 25] [--first 20] [--input 0x...]
import { isBuiltin, registerHooks } from 'node:module'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'

const { values: opt, positionals } = parseArgs({
  allowPositionals: true,
  options: { secs: { type: 'string', default: '25' }, first: { type: 'string', default: '20' }, input: { type: 'string' } },
})
globalThis.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} } // lib.ts reads it

const SITE = new URL('../site/src/', import.meta.url)
const { rpc } = await import(new URL('data/robinhood.ts', SITE))
const { launchpad } = await import(new URL('data/launchpad.ts', SITE))
const { hooks } = await import(new URL('tools/lib.ts', SITE))

const KINDS = ['line', 'step', 'ring', 'bars', 'stack', 'band', 'table']
const r = {
  metaProblems: [], errors: [], blocked: [], callErrors: [], answered: [], problems: [], readings: 0, firstMs: null,
  events: 0, eventProblems: [], hidden: null, notFound: false, input: null, callsAfterStop: 0, last: null,
}
const note = (list, s) => list.includes(s) || list.length >= 12 || list.push(s)
process.on('unhandledRejection', (e) => note(r.errors, 'unhandled rejection: ' + (e?.message ?? String(e))))
process.on('uncaughtException', (e) => note(r.errors, 'uncaught: ' + (e?.message ?? String(e))))

// The network: the data kit's hosts and nothing else, whatever the tool's code tries. The lint and the type check come
// first; this is the wall behind them, because this run happens on the server, outside the browser sandbox and its CSP.
const { LAUNCH_API } = await import(new URL('data/sources.ts', SITE))
const HOSTS = new Set(['https://rpc.mainnet.chain.robinhood.com', new URL(LAUNCH_API).origin])
const net = { fetch: globalThis.fetch, WebSocket: globalThis.WebSocket }
const reachable = (u) => {
  try {
    return HOSTS.has(new URL(u?.url ?? u).origin)
  } catch {
    return false
  }
}
globalThis.fetch = (u, o) => (reachable(u) ? net.fetch(u, o) : Promise.reject(new Error('blocked: network')))
globalThis.WebSocket = class extends net.WebSocket {
  constructor(u, p) {
    if (!reachable(u)) throw new Error('blocked: network')
    super(u, p)
  }
}
for (const k of ['getBuiltinModule', 'binding', '_linkedBinding', 'dlopen', 'kill']) process[k] = undefined
// From here on no built-in module loads. The kit is already in, so anything that asks for one now is the tool: an
// import of node:net or node:fs that got past the lint fails here.
registerHooks({
  resolve(specifier, context, next) {
    if (isBuiltin(specifier)) throw new Error('blocked: ' + specifier)
    return next(specifier, context)
  },
})

let def
try {
  def = (await import(pathToFileURL(positionals[0]).href)).default
} catch (e) {
  console.log(JSON.stringify({ ok: false, fails: ['the file does not load: ' + e.message] }))
  process.exit(0)
}

// ---- metadata, as ToolMeta's comments define it
const m = def ?? {}
const bad = (cond, msg) => cond && r.metaProblems.push(msg)
bad(!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(m.slug ?? '') || m.slug.length > 32, 'slug must be kebab-case, <= 32 chars')
bad(!m.name || m.name.length > 22, 'name must be 1-22 chars')
bad(!m.ask || m.ask.length > 72 || !/[?.]$/.test(m.ask), 'ask must be <= 72 chars and end with ? or .')
bad(!m.summary || m.summary.length > 96, 'summary must be 1-96 chars')
bad(!Array.isArray(m.sources) || !m.sources.length || m.sources.some((s) => !['robinhood', 'launches', 'pools'].includes(s)), 'sources must list robinhood, launches or pools')
bad(!Array.isArray(m.calls) || !m.calls.length || m.calls.some((c) => !m.sources?.includes(c.source) || typeof c.call !== 'string'), 'every call needs a declared source and a call string')
bad(!KINDS.includes(m.readout), 'readout must be one of ' + KINDS.join(', '))
bad(!(m.cadenceMs >= 0), 'cadenceMs must be a number >= 0')
bad(!Array.isArray(m.keywords) || m.keywords.length < 8 || m.keywords.length > 16 || m.keywords.some((k) => k !== k.toLowerCase()), 'keywords must be 8-16 lower-case words')
bad(!/^\d+\.\d+\.\d+$/.test(m.version ?? ''), 'version must be semver')
bad(typeof m.run !== 'function', 'run must be a function')
bad(m.needs === 'token' && typeof m.defaultInput !== 'function', "needs: 'token' tools need defaultInput")

// ---- the kit, wrapped like runtime.ts wrapKit()
const ctrl = new AbortController()
const { signal } = ctrl
const stops = []
const t0 = Date.now()
let stopped = false

function pathMatches(call, path) {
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
const find = (source, ok) => (m.calls ?? []).find((c) => c.source === source && ok(c.call.split(/\s+/), c))
const seen = new Set()
const answered = (c, ms) => seen.has(c) || (seen.add(c), r.answered.push(`${c.call}: ${Math.round(ms)} ms`))
const track = (c, p) => {
  if (stopped) r.callsAfterStop++
  const t = performance.now()
  return p.then((v) => (answered(c, performance.now() - t), v), (e) => { note(r.callErrors, `${c.call}: ${e.message}`); throw e })
}
const blocked = (what) => (note(r.blocked, what), Promise.reject(new Error('blocked: ' + what)))

// Both indexer sources answer GETs from the same API; each tool may only reach the routes it declared under each.
const getter = (source) => (path, ttl) => {
  const c = find(source, (_, call) => pathMatches(call.call, path))
  return c ? track(c, launchpad(path, ttl)) : blocked(source + ' ' + path.split('?')[0])
}
const kit = {
  robinhood: {
    rpc: (method, params, ttl) => {
      const c = find('robinhood', (w) => w[0] === method)
      return c ? track(c, rpc(method, params, ttl)) : blocked('robinhood ' + method)
    },
  },
  launches: { get: getter('launches') },
  pools: { get: getter('pools') },
}

// ---- readings, as Reading's comments define them
const nums = (x) => [
  x.at, ...(x.series ?? []).flatMap((p) => [p.t, p.v]), ...(x.bars ?? []).map((b) => b.value), ...(x.stack ?? []).map((s) => s.pct),
  ...(x.ring ? [x.ring.value, x.ring.max, x.ring.second?.value ?? 0, x.ring.second?.max ?? 1] : []),
  ...(x.band ? [x.band.left, x.band.right] : []),
]
function checkReading(x) {
  const p = []
  const texts = [x.value, x.label, x.answer, ...(x.stats ?? []).flatMap((s) => [s.label, s.value]), ...(x.rows ?? []).flatMap((row) => row.cells ?? [])]
  if (!nums(x).every(Number.isFinite) || texts.some((t) => typeof t === 'string' && /NaN|Infinity|undefined|\[object/.test(t))) p.push('a number is not real (NaN, Infinity or undefined)')
  if (!(x.at > 1.6e12 && x.at < Date.now() + 60_000)) p.push('at must be the data time in ms')
  if (typeof x.value !== 'string' || !x.value) p.push('value must be a non-empty string')
  if (!x.label || x.label.length > 28) p.push(`label must be 1-28 chars (got ${x.label?.length ?? 0})`)
  if (!x.answer || x.answer.length > 96) p.push(`answer must be 1-96 chars (got ${x.answer?.length ?? 0})`)
  if (!Array.isArray(x.stats) || x.stats.length < 2 || x.stats.length > 4) p.push(`stats must have 2-4 items (got ${x.stats?.length ?? 0})`)
  const k = m.readout
  if ((k === 'line' || k === 'step') && x.series?.some((s, i) => i && s.t < x.series[i - 1].t)) p.push('series must be oldest first')
  if (k === 'bars' && !(x.bars?.length >= 1)) p.push('bars readout needs bars')
  if (k === 'table' && !(x.columns?.length && x.rows?.length)) p.push('table readout needs columns and rows')
  if (x.rows?.some((row) => row.cells?.length !== x.columns?.length)) p.push('every row needs as many cells as columns')
  if (k === 'ring' && !(x.ring && x.ring.max > 0)) p.push('ring readout needs ring.max > 0')
  if (k === 'stack' && !(x.stack?.length && Math.abs(x.stack.reduce((s, y) => s + y.pct, 0) - 100) < 1)) p.push('stack pct must add up to 100')
  if (k === 'band' && !x.band) p.push('band readout needs band')
  return p
}

const set = (x) => {
  if (signal.aborted) return
  r.readings++
  r.firstMs ??= Date.now() - t0
  for (const p of checkReading(x)) note(r.problems, p)
  r.last = x
}
const ctx = {
  kit,
  input: undefined,
  signal,
  emit: (e) => {
    if (signal.aborted) return
    r.events++
    if (!e?.id || !e.text || e.text.length > 90 || !(e.at > 1.6e12)) note(r.eventProblems, 'event needs id, text <= 90 chars and at in ms')
  },
  log: () => {},
}
hooks.set(ctx, { hidden: (n) => (r.hidden = Math.max(r.hidden ?? 0, n)), notFound: () => (r.notFound = true) })

if (!r.metaProblems.length) {
  try {
    if (m.needs === 'token') {
      ctx.input = opt.input?.toLowerCase() ?? (await m.defaultInput(kit, signal)).address
      r.input = ctx.input
    }
    const stop = m.run(ctx, set)
    if (typeof stop !== 'function') note(r.errors, 'run() must return its cleanup function')
    else stops.push(stop)
  } catch (e) {
    note(r.errors, 'run threw: ' + e.message)
  }
  await new Promise((res) => setTimeout(res, Number(opt.secs) * 1000))
}
finish()

async function finish() {
  stopped = true
  ctrl.abort()
  for (const s of stops) {
    try {
      s()
    } catch (e) {
      note(r.errors, 'cleanup threw: ' + e.message)
    }
  }
  await new Promise((res) => setTimeout(res, 1500))
  const first = Number(opt.first) * 1000
  const fails = [
    ...r.metaProblems.map((s) => 'meta: ' + s),
    ...r.errors,
    ...r.blocked.map((s) => 'blocked undeclared call: ' + s),
    ...(r.readings ? [] : [`no reading in ${opt.secs} s` + (r.callErrors.length ? ` (call errors: ${r.callErrors.slice(0, 3).join('; ')})` : '')]),
    ...(r.firstMs > first ? [`first reading took ${(r.firstMs / 1000).toFixed(1)} s (limit ${opt.first} s)`] : []),
    ...r.problems.map((s) => 'reading: ' + s),
    // A line may start from one point; by the last reading it must have two.
    ...((m.readout === 'line' || m.readout === 'step') && r.last && !(r.last.series?.length >= 2) ? [`reading: ${m.readout} needs series with 2+ points by the last reading`] : []),
    ...r.eventProblems,
    ...(r.notFound ? ['the token was not found'] : []),
  ]
  const x = r.last
  if (x) {
    if (x.series) x.series = { n: x.series.length, first: x.series[0], last: x.series.at(-1) }
    if (x.rows) x.rows = x.rows.slice(0, 5)
    if (x.bars) x.bars = x.bars.slice(0, 6)
  }
  const meta = Object.fromEntries(Object.entries(m ?? {}).filter(([, v]) => typeof v !== 'function'))
  console.log(JSON.stringify({ ok: fails.length === 0, fails, ...r, meta }))
  process.exit(0)
}
