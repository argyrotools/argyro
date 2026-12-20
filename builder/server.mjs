// The build server: the backend the site calls to build a tool from a sentence and to load built tools.
//   POST /api/build { sentence, input? }  ->  text/event-stream: `stage` events ({ at, stage, text, ms? }), then one
//                                             `done` ({ phase: 'live', slug, ms, tool } | { phase: 'failed', reason }
//                                             | { phase: 'limit', resetsAt })
//   GET  /api/tools                       ->  every built tool's metadata, newest first
//   GET  /api/tools/<slug>                ->  { meta, source, bundle }
//   GET  /api/health                      ->  { ok, tools }
//   GET  /api/holder/message?address=&origin=  ->  { message }   the sign-in text for the wallet to sign
//   POST /api/holder { message, signature }    ->  { address, tokens, need, holder, cap, pass }
//   GET  /api/holder?pass=                     ->  { address, tokens, need, holder, cap }   (holder.mjs)
// A build that carries a holder's pass (body.pass) runs on the bigger model, 50 a day per wallet.
// node server.mjs [--port 5300] [--public]
//
// --public is the production mode, behind a Cloudflare Tunnel. Builds bill the API key in the environment instead
// of the CLI's own login, every build passes the Turnstile check, a daily dollar budget caps the
// spend, and only the site's own origins may call. It refuses to start without:
//   ANTHROPIC_API_KEY, TURNSTILE_SECRET            secrets, from the environment
//   ALLOWED_ORIGINS=https://a.com,https://www.a.com
//   TURNSTILE_HOSTNAMES=a.com,www.a.com
//   DAILY_USD=3                                    optional, the day's API budget in dollars (UTC days)
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { build } from './build.mjs'
import { bundle } from './bundle.mjs'
import { HOLD_MIN, balanceOf, passFor, passKey, readPass, signInMessage, verifySignIn, whole } from './holder.mjs'

const { values: opt } = parseArgs({ options: { port: { type: 'string', default: '5300' }, public: { type: 'boolean', default: false } } })
const PUBLIC = opt.public
const env = (k) => process.env[k]?.trim() ?? ''
const list = (k) => env(k).split(',').map((x) => x.trim()).filter(Boolean)
const ORIGINS = new Set(list('ALLOWED_ORIGINS'))
const BOT_HOSTS = new Set(list('TURNSTILE_HOSTNAMES'))
const DAILY_USD = Number(env('DAILY_USD') || 3)
if (PUBLIC) {
  const missing = ['ANTHROPIC_API_KEY', 'TURNSTILE_SECRET', 'ALLOWED_ORIGINS', 'TURNSTILE_HOSTNAMES'].filter((k) => !env(k))
  if (!(DAILY_USD >= 0)) missing.push('DAILY_USD as a number')
  if (missing.length) {
    console.error('--public needs ' + missing.join(', '))
    process.exit(1)
  }
  if (/^[123]x0{20,}/.test(env('TURNSTILE_SECRET'))) console.warn('WARNING: TURNSTILE_SECRET is a test key, every token passes')
}
const HERE = fileURLToPath(new URL('./', import.meta.url))
// Public builds keep a shelf (and a spend file) of their own, so a dev build never overwrites a public tool.
const ROOT = HERE + (PUBLIC ? 'data/public/' : 'data/')
const DATA = ROOT + 'tools/'
const HOUSE = new Set(readdirSync(HERE + '../site/src/tools/seed').map((f) => f.replace(/\.ts$/, '')))
const DAILY_CAP = PUBLIC ? 10 : 30 // builds a day per address
const HOLDER_CAP = 50 // builds a day per holder wallet, on the bigger model
const HOLDER_MODEL = 'sonnet'
const MAX_RUNNING = 3
const MAX_WAITING = 6 // past this many in line, a build is turned away (about a minute and a half of waiting)

mkdirSync(DATA, { recursive: true })
passKey(ROOT + 'holder.key')
const tools = new Map(readdirSync(DATA).filter((f) => f.endsWith('.json')).map((f) => {
  const t = JSON.parse(readFileSync(DATA + f, 'utf8'))
  return [t.meta.slug, t]
}))
const used = new Map() // 'ip|day' -> builds started
let running = 0
let seq = 0 // two builds can start in the same millisecond
const waiting = [] // builds waiting for a free slot, oldest first
const free = () => (waiting.length ? waiting.shift()() : running--) // a finished build hands its slot to the next in line

// The day's API spend, kept across restarts so a crash loop cannot reset the budget.
const SPEND = ROOT + 'spend.json'
let spend = { day: '', usd: 0, builds: 0 }
try {
  spend = JSON.parse(readFileSync(SPEND, 'utf8'))
} catch {}
const today = () => (spend.day === day() ? spend : (spend = { day: day(), usd: 0, builds: 0 }))
function addSpend(usd) {
  const s = today()
  s.usd += usd || 0
  s.builds++
  writeFileSync(SPEND, JSON.stringify(s))
}

const day = () => new Date().toISOString().slice(0, 10)
const nextMidnight = () => Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate() + 1)
const summary = (t) => ({ ...t.meta, built: { sentence: t.sentence, at: t.createdAt, ms: t.buildMs, tries: t.tries } })

// Behind the tunnel every request arrives from cloudflared on this machine; Cloudflare names the visitor.
const clientIp = (req) => (PUBLIC && req.headers['cf-connecting-ip']) || req.socket.remoteAddress

// Cloudflare Turnstile: the token the page got for this build, redeemed once. Fails closed. Test keys answer with
// hostname example.com and no action.
async function botCheck(token, ip) {
  if (typeof token !== 'string' || !token || token.length > 2048) return false
  try {
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: new URLSearchParams({ secret: env('TURNSTILE_SECRET'), response: token, ...(ip ? { remoteip: ip } : {}) }),
      signal: AbortSignal.timeout(10_000),
    })
    const j = await r.json()
    return j.success === true && BOT_HOSTS.has(j.hostname) && (j.action === 'build' || j.metadata?.result_with_testing_key === true)
  } catch {
    return false
  }
}

// The site's own origins (in dev: any local port).
const originOk = (origin) => (PUBLIC ? ORIGINS.has(origin) : /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin))

function cors(req, res) {
  const origin = req.headers.origin ?? ''
  if (originOk(origin)) {
    res.setHeader('access-control-allow-origin', origin)
    res.setHeader('vary', 'origin')
    res.setHeader('access-control-allow-methods', 'GET, POST')
    res.setHeader('access-control-allow-headers', 'content-type')
  }
}
const json = (res, status, body) => {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
  res.end(JSON.stringify(body))
}

// A slug the shelf does not use yet; the file's own slug and path follow it.
function freeSlug(slug) {
  let s = slug
  for (let n = 2; HOUSE.has(s) || tools.has(s); n++) s = `${slug}-${n}`
  return s
}

async function handleBuild(req, res, body) {
  const sentence = typeof body.sentence === 'string' ? body.sentence.trim().slice(0, 200) : ''
  const input = typeof body.input === 'string' && /^0x[0-9a-fA-F]{40}$/.test(body.input) ? body.input.toLowerCase() : undefined
  if (!sentence) return json(res, 400, { error: 'sentence required' })
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' })
  const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
  const stage = (st, text, ms) => send('stage', { at: Date.now(), stage: st, text, ...(ms === undefined ? {} : { ms }) })
  const ip = clientIp(req)

  if (PUBLIC && !(await botCheck(body.token, ip))) {
    send('done', { phase: 'failed', reason: 'The browser check did not pass. Reload the page and try again.' })
    return res.end()
  }
  // The same sentence again opens the tool it already built.
  const same = [...tools.values()].find((t) => t.sentence.toLowerCase() === sentence.toLowerCase())
  if (same) {
    send('done', { phase: 'live', slug: same.meta.slug, ms: same.buildMs, tool: summary(same) })
    return res.end()
  }
  // A holder's pass moves the build onto the wallet's own count and the bigger model, while the wallet still holds.
  // A build on the bigger model costs ~24x a free one ($0.11 against $0.005, measured 20 Dec), so holders get it while
  // the day's spend is under half the budget; past that their builds run on the free model and the other half stays
  // with free builds. Known limit: one shared budget; give holders their own if they ever use half of it.
  let holder = null
  const passed = readPass(body.pass)
  if (passed) {
    try {
      if ((await balanceOf(passed)) >= HOLD_MIN) holder = passed
    } catch {}
  }
  const big = !!holder && today().usd < DAILY_USD / 2
  const key = holder ? `w:${holder}|${day()}` : `${ip}|${day()}`
  if ((used.get(key) ?? 0) >= (holder ? HOLDER_CAP : DAILY_CAP) || (PUBLIC && today().usd >= DAILY_USD)) {
    send('done', { phase: 'limit', resetsAt: nextMidnight() })
    return res.end()
  }
  if (running < MAX_RUNNING) running++
  else if (waiting.length >= MAX_WAITING) {
    send('done', { phase: 'failed', reason: 'Every builder is busy right now. Try again in a minute.' })
    return res.end()
  } else {
    stage('reading', `Waiting for a free builder, ${waiting.length + 1} in line.`)
    // A visitor who leaves the line gives up their place; a slot handed over is theirs to use.
    const go = await new Promise((resolve) => {
      const take = () => resolve(true)
      waiting.push(take)
      res.on('close', () => {
        const i = waiting.indexOf(take)
        if (i >= 0) waiting.splice(i, 1), resolve(false)
      })
    })
    if (!go) return res.end()
  }
  used.set(key, (used.get(key) ?? 0) + 1)
  const t0 = Date.now()
  try {
    stage('reading', `“${sentence}”`)
    const token = input ? { address: input, symbol: 'the token' } : undefined
    const onStage = big ? (st, text, ms) => stage(st, text === 'Writing the tool.' ? 'Writing the tool on the bigger model.' : text, ms) : stage
    const r = await build(sentence, {
      id: `${PUBLIC ? 'p' : 'b'}${t0}-${++seq}`, token, secs: 10, first: 8, key: PUBLIC, onStage, ...(big ? { model: HOLDER_MODEL } : {}),
    })
    addSpend(r.cost)
    // The API's own walls (out of credit, past the key's spend limit) read as today's free builds being used up.
    const wall = r.attempts.at(-1)?.fails?.[0] ?? ''
    if (/credit balance|usage limit/i.test(wall)) {
      console.error(new Date().toISOString(), 'API wall:', wall.slice(0, 160))
      return send('done', { phase: 'limit', resetsAt: nextMidnight() })
    }
    if (r.refused) return send('done', { phase: 'failed', reason: r.reason })
    if (!r.pass || !r.meta) return send('done', { phase: 'failed', reason: '' })

    const slug = freeSlug(r.meta.slug)
    // The file's own slug and path follow the free slug, and its author is the builder's (no wallet yet: 0x0), never
    // the house, whatever the model copied from the examples.
    let source = readFileSync(r.file, 'utf8')
    const stamped = source
      .replace(`slug: '${r.meta.slug}'`, `slug: '${slug}'`)
      .replace(`built/${r.meta.slug}.ts`, `built/${slug}.ts`)
      .replace(/author: '[^']*'/, "author: '0x0'")
    if (stamped !== source) writeFileSync(r.file, (source = stamped))
    const meta = { ...r.meta, slug, file: `src/tools/built/${slug}.ts`, author: '0x0' }
    const tool = {
      meta, source, bundle: await bundle(r.file), sentence, input, createdAt: Date.now(), buildMs: Date.now() - t0,
      tries: r.tries, cost: r.cost, model: r.attempts.at(-1).models?.find((m) => m.includes(r.model)) ?? r.attempts.at(-1).models?.[0], effort: r.effort, ...(holder ? { holder: true } : {}),
    }
    writeFileSync(DATA + slug + '.json', JSON.stringify(tool))
    tools.set(slug, tool)
    stage('live', `${r.reading.value}, ${r.reading.label}`)
    send('done', { phase: 'live', slug, ms: tool.buildMs, tool: summary(tool) })
  } catch (e) {
    console.error(e)
    send('done', { phase: 'failed', reason: '' })
  } finally {
    free()
    res.end()
  }
}

// A JSON body of at most 4 kB, or null after answering the error.
async function readBody(req, res) {
  let raw = ''
  for await (const chunk of req) {
    raw += chunk
    if (raw.length > 4_000) return json(res, 413, { error: 'too long' }), null
  }
  try {
    const body = JSON.parse(raw)
    if (body && typeof body === 'object') return body
  } catch {}
  return json(res, 400, { error: 'bad json' }), null
}

// What a wallet holds and gets. Fails as 503 when the chain does not answer.
async function holderStatus(res, address, extra = {}) {
  let tokens
  try {
    tokens = await balanceOf(address)
  } catch {
    return json(res, 503, { error: 'Robinhood Chain did not answer. Try again in a minute.' })
  }
  const holder = tokens >= HOLD_MIN
  json(res, 200, { address, tokens: whole(tokens), need: whole(HOLD_MIN), holder, cap: holder ? HOLDER_CAP : DAILY_CAP, ...extra })
}

// Sign-in calls per visitor per hour: each one reads the chain.
function holderLimited(req, res) {
  const key = `h:${clientIp(req)}|${new Date().toISOString().slice(0, 13)}`
  const n = (used.get(key) ?? 0) + 1
  used.set(key, n)
  if (n > 60) return json(res, 429, { error: 'Too many sign-ins from here. Try again in an hour.' }), true
  return false
}

createServer(async (req, res) => {
  cors(req, res)
  const url = new URL(req.url, 'http://x')
  if (req.method === 'OPTIONS') return res.writeHead(204).end()
  if (req.method === 'GET' && url.pathname === '/') {
    const routes = ['GET /api/health', 'GET /api/tools', 'GET /api/tools/<slug>', 'POST /api/build', 'GET /api/holder/message', 'POST /api/holder', 'GET /api/holder']
    return json(res, 200, { name: 'Argyro build server', site: 'https://argyro.io', routes })
  }
  if (url.pathname === '/api/holder/message' && req.method === 'GET') {
    if (holderLimited(req, res)) return
    const origin = url.searchParams.get('origin') ?? ''
    const message = originOk(origin) ? signInMessage(url.searchParams.get('address') ?? '', origin) : null
    return message ? json(res, 200, { message }) : json(res, 400, { error: 'bad address or origin' })
  }
  if (url.pathname === '/api/holder' && req.method === 'POST') {
    if (holderLimited(req, res)) return
    const body = await readBody(req, res)
    if (!body) return
    const v = verifySignIn(body.message, body.signature, originOk)
    if (v.error) return json(res, 400, { error: v.error })
    return holderStatus(res, v.address, { pass: passFor(v.address) })
  }
  if (url.pathname === '/api/holder' && req.method === 'GET') {
    if (holderLimited(req, res)) return
    const address = readPass(url.searchParams.get('pass'))
    return address ? holderStatus(res, address) : json(res, 401, { error: 'Sign in again.' })
  }
  if (req.method === 'GET' && url.pathname === '/api/health') return json(res, 200, { ok: true, tools: tools.size })
  if (req.method === 'GET' && url.pathname === '/api/tools') {
    return json(res, 200, [...tools.values()].sort((a, b) => b.createdAt - a.createdAt).map(summary))
  }
  const m = url.pathname.match(/^\/api\/tools\/([a-z0-9-]+)$/)
  if (req.method === 'GET' && m) {
    const t = tools.get(m[1])
    return t ? json(res, 200, { meta: summary(t), source: t.source, bundle: t.bundle }) : json(res, 404, { error: 'no such tool' })
  }
  if (req.method === 'POST' && url.pathname === '/api/build') {
    const body = await readBody(req, res)
    return body && handleBuild(req, res, body)
  }
  json(res, 404, { error: 'not found' })
}).listen(Number(opt.port), '127.0.0.1', () =>
  console.log(`build server on http://127.0.0.1:${opt.port}, ${tools.size} built tools` +
    (PUBLIC ? `, PUBLIC: API key, Turnstile, $${DAILY_USD}/day (spent $${today().usd.toFixed(3)}), origins ${[...ORIGINS].join(' ')}` : ', local')))
