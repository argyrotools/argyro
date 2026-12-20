// The launch indexer. The launch venue on Robinhood Chain has no public API, so this follows its factory and bonding
// curves and serves the read API the site's launch tools call. In memory: launches of the last 3 days (older ones, up
// to ~12 days, load when they trade or are asked for) and trades of the last 24 h; a restart backfills in about a
// minute. Node 22+, no dependencies.
//
//   node indexer/index.mjs              serves http://127.0.0.1:5301
//   node indexer/index.mjs --selftest   checks the decoders and exits
//
// Routes (GET, CORS *):
//   /api/tokens?sort=new|progress|graduated|trending|fees&stage=new|graduating|graduated&limit=1..100&page=1..
//                                       curve launches and instant ones (instant: true, a pool from birth: no curve,
//                                       so a stage filter and sort=graduated leave them out)
//   /api/tokens/{token}                 one launch card
//   /api/tokens/{token}/holders?limit=  top wallets, shares of supply
//   /api/tokens/{token}/trades?limit=   newest first, last 24 h
//   /api/wallets/{wallet}/launches?limit=&page=   launches by one creator, last 3 days
//   /api/swaps/recent?limit=&by=creator&side=buy|sell   newest trades across all launches (by=creator: only a launch's
//                                       own creator trading it)
//   /api/eth                            ETH/USD from the chain's busiest ETH-USDG pools: price, 1 h and 24 h change,
//                                       the last hour a minute apart, depth for a 1% move, the pools
//   /api/eth/swaps?minUsd=&limit=       newest ETH trades on those pools
//   /api/eth/flow?minutes=              ETH bought and sold on those pools, a minute apart
//   /api/gas                            gas price now and what a swap, a launch buy and a transfer cost
//   /api/stats   /health
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'

const PORT = Number(process.env.PORT ?? 5301)
const HOST = process.env.HOST ?? '127.0.0.1'
const PUBLIC_URL = process.env.PUBLIC_URL ?? `http://${HOST}:${PORT}` // where browsers reach this server (logo links)
const LAUNCH_DAYS = 3
const TRADE_HOURS = 24
const HOUR = 3_600_000

const LOGS_RPC = 'https://robinhood.daybreak-rpc.network' // getLogs spans at most 2000 blocks; takes batches
const WIDE_RPC = 'https://rpc.mainnet.chain.robinhood.com' // getLogs up to 10M blocks with an address filter; 429s on bursts
const BLOCK_S = 0.108 // seconds per block, measured Dec 2026
const WIDE_SPAN = 9_990_000

const FACTORY = '0x7ed598bcef8bd9edd8c97a195c6d13f40801ec7e'
// Since 1 Dec 2026 a second factory opens a token straight into its own Uniswap v4 pool (native ETH, fee 0, tick
// spacing 200, the venue's hook): no curve. Their trades are their pools' Swap logs, with the hook's fee logs and the
// tokens' transfers (who traded).
const INSTANT_FACTORY = '0x134216de473810945cd63d6c874e7a5c42e64ced'
// The venue's hook on those pools: it takes every swap's fees in ETH, a trade fee and the creator's own fee.
const HOOK = '0xb496109611aafb4f4b3792fff19f7bc80e5d65cc'
const ROUTER = '0xe33e9e479df8802cb0866d5d05258bec4cf62948'
const ZERO = '0x0000000000000000000000000000000000000000'
// Venue contracts that hold supply for a pool, not for a person: the factory, two graduation helpers and the pool
// manager, read off a graduation transaction. Each launch's own curve joins them.
const POOL_HOLDERS = [FACTORY, '0x267444d099b10fb5ed7c3cc7b7c767adca574952', '0xc7819b64a1daecd7ec19856d026cb14efbd89046', '0x8366a39cc670b4001a1121b8f6a443a643e40951']
const BURNED = new Set([ZERO, '0x000000000000000000000000000000000000dead'])

// From `cast keccak` and `cast sig`.
const TOPIC = {
  launched: '0x8d4aad4953d0ca700d468f3753aa14432d1b35b43ec6409f051fb6aa43a89607', // TokenLaunched(address,address,address,address,uint256,uint256)
  buy: '0xec36bf571f136799e8dc0b0b8bea4b04d8bd3d43de838aab0d5fc21d4cbfc455', // CurveBuy(address,address,uint256,uint256,uint256,uint256)
  sell: '0x8113d738abdcb6b38357e9d53a54a7157861a09031b453651f0fe7fe151f59df', // CurveSell(address,address,uint256,uint256,uint256,uint256)
  graduated: '0x0a44ef75df69c534f43cd6c1aa3ef8983065fe5fe79ef9e79f6494e6f258c259', // PoolGraduated(address,uint256,uint256,uint256)
  transfer: '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef', // Transfer(address,address,uint256)
  // the v4 pool manager's Initialize(bytes32,address,address,uint24,int24,address,uint160,int24)
  init: '0xdd466e674ea557f56295e2d0218a125ea4b4f0f6f3307b95f85e6110838d6438',
  // and Swap(bytes32,address,int128,int128,uint160,uint128,int24,uint24)
  swap: '0x40e9cecb9f5f1f1c5b9c97dec2917b7ee92e57ba5563708daca94dd84ad7112f',
  // the instant factory's launch (topics: token, creator, fee wallet), read off a launch's own log (block 140,417,501)
  instant: '0x842c5bda411a0e2bd89d5c6ff6127908991b5ace838b8ffea29341800846f331',
  // the hook's fees on one swap (topic: pool id; data: 0, the trade fee, the creator's own fee, both in ETH), read off
  // $ARGYRO's pool, where 252 of 253 swaps carry one (the opening buy pays none)
  fee: '0xc532c43b3423e14ef72748f1c8291238829ca0af8ba9b67975ad1483485a4b4d',
}
const SEL = {
  name: '0x06fdde03', symbol: '0x95d89b41', logo: '0xfb7f21eb', totalSupply: '0x18160ddd',
  getReserves: '0x0902f1ac', realQuoteReserve: '0x4f1f58fd', graduated: '0xe7c2b772',
}

// ---------- decoding ----------

const hex = (n) => '0x' + n.toString(16)
const word = (data, i) => BigInt('0x' + (data.slice(2 + 64 * i, 66 + 64 * i) || '0'))
const addr = (topic) => '0x' + topic.slice(26).toLowerCase()

// An ABI-encoded string, or null.
function text(result) {
  try {
    const at = 2 + Number(word(result, 0)) * 2
    const len = Number(BigInt('0x' + result.slice(at, at + 64)))
    if (len > 4096 || result.length < at + 64 + len * 2) return null
    return Buffer.from(result.slice(at + 64, at + 64 + len * 2), 'hex').toString('utf8')
  } catch {
    return null
  }
}

// Anyone can deploy a token: names lose control and direction-changing characters and are capped.
const clean = (s, max) => (s ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, '').trim().slice(0, max)

// Where a launch's logo lives: an https URL, a plain http one on an IP address (some creators' image servers;
// publicHost() keeps out the private ones at fetch time), or an IPFS path (fetched through a gateway that answers).
function logoSource(s) {
  s = (s ?? '').trim()
  const ipfs = s.match(/^ipfs:\/\/(?:ipfs\/)?([^\s"'<>\\?#]{10,300})$/) ?? s.match(/^https:\/\/[^/\s]+\/ipfs\/([^\s"'<>\\?#]{10,300})$/)
  if (ipfs) return 'ipfs://' + ipfs[1]
  return /^(?:https:\/\/|http:\/\/\d+\.\d+\.\d+\.\d+\/)[^\s"'<>\\]{4,500}$/.test(s) ? s : null
}

// Launches that copy a word on the blocklist are marked hidden and never listed. The blocklist is configuration:
// HIDDEN_HASHES, the FNV-1a hashes of the upper-case words, comma-separated (the site checks the same list).
const HIDDEN = new Set((process.env.HIDDEN_HASHES ?? '').split(',').map((h) => h.trim()).filter((h) => /^[0-9a-f]{8}$/.test(h)))
function fnv1a(s) {
  let h = 0x811c9dc5
  for (const b of new TextEncoder().encode(s)) h = Math.imul(h ^ b, 0x01000193) >>> 0
  return h.toString(16).padStart(8, '0')
}
// A blocked word as four or more letters in a row of the symbol, or as a whole word of the name.
function isHiddenCopy(name, symbol, hashes = HIDDEN) {
  if (!hashes.size) return false
  const s = symbol.toUpperCase().replace(/[^A-Z]/g, '')
  for (let i = 0; i < s.length; i++) for (let j = i + 4; j <= s.length; j++) if (hashes.has(fnv1a(s.slice(i, j)))) return true
  return name.toUpperCase().split(/[^A-Z]+/).some((w) => hashes.has(fnv1a(w)))
}

// ---------- RPC ----------

const HEADERS = { 'content-type': 'application/json', 'user-agent': 'argyro-indexer (+https://argyro.io)' }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// POST JSON; a busy or failed answer (429, 5xx, network) is retried after 1, 2 and 4 s.
async function post(url, body) {
  for (let i = 0; ; i++) {
    let res
    try {
      res = await fetch(url, { method: 'POST', headers: HEADERS, body: JSON.stringify(body), signal: AbortSignal.timeout(30_000) })
    } catch (e) {
      if (i >= 3) throw e
    }
    if (res?.ok) return res.json()
    if (res && res.status !== 429 && res.status < 500) throw new Error(`HTTP ${res.status}`)
    if (i >= 3) throw new Error(`HTTP ${res?.status}`)
    await sleep(1000 * 2 ** i)
  }
}

let rid = 0
async function rpc(url, method, params) {
  const a = await post(url, { jsonrpc: '2.0', id: ++rid, method, params })
  if (a.error) throw new Error(`${method}: ${a.error.message}`)
  return a.result
}

// Run fn over items, n at a time, answers in order.
async function each(items, n, fn) {
  const out = new Array(items.length)
  let next = 0
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) {
      const i = next++
      out[i] = await fn(items[i])
    }
  }))
  return out
}

// Many view calls as one eth_call through Multicall3's aggregate3 (failures allowed), 200 a call, 2 calls at a time.
// Every call here is a bare 4-byte selector. A revert or an empty answer gives null.
const MULTICALL = '0xca11bde05977b3631167028862be2a173976ca11'
const w32 = (n) => n.toString(16).padStart(64, '0')
async function calls(list) {
  const parts = []
  for (let i = 0; i < list.length; i += 200) parts.push(list.slice(i, i + 200))
  const answers = await each(parts, 2, async (part) => {
    let data = '0x82ad56cb' + w32(32) + w32(part.length) // aggregate3((address,bool,bytes)[])
    part.forEach((_, i) => (data += w32(32 * part.length + 160 * i)))
    for (const [to, sel] of part) data += to.slice(2).padStart(64, '0') + w32(1) + w32(96) + w32(4) + sel.slice(2).padEnd(64, '0')
    const d = (await rpc(LOGS_RPC, 'eth_call', [{ to: MULTICALL, data }, 'latest'])).slice(2)
    const at = (byte) => Number(BigInt('0x' + (d.slice(byte * 2, byte * 2 + 64) || '0')))
    const base = at(0) + 32
    return part.map((_, i) => {
      const t = base + at(base + 32 * i)
      const b = t + at(t + 32)
      const len = at(b)
      return at(t) === 1 && len ? '0x' + d.slice((b + 32) * 2, (b + 32 + len) * 2) : null
    })
  })
  return answers.flat()
}

// ---------- state ----------

const tokens = new Map() // token address -> launch
const byCurve = new Map() // curve address -> launch
const graduations = new Map() // token address -> ms, every graduation seen, for launches found later
let trades = [] // last 24 h, chain order
const stale = new Set() // launches whose name or curve state needs reading
const archive = new Map() // token or curve address -> launch event older than 3 days, loaded on first use
const instants = new Map() // token address -> instant launch of the last ~12 days
const instantPools = new Map() // pool id -> instant launch
const poolOf = new Map() // token -> its pool's Initialize log on the pool manager (it comes before the launch's own)
let instantsLoaded = false // the instant trades of the 24 h before start, read in the background
let head = 0 // last block indexed
let tip = 0 // the chain's last block, as last seen
let syncedAt = 0
let ethUsd = 0
let ready = false

function addLaunch(l) {
  const address = addr(l.topics[1])
  if (tokens.has(address)) return tokens.get(address)
  // Known limit: launches paired with plain ETH only (84%); other pairs need their own decimals and price
  if ('0x' + l.data.slice(26, 66) !== ZERO) return null
  const t = {
    address, curve: addr(l.topics[2]), creator: addr(l.topics[3]),
    block: Number(l.blockNumber), launchedAt: Number(l.blockTimestamp) * 1000, threshold: word(l.data, 2),
    name: null, symbol: null, logoSrc: null, supply: 10n ** 27n, hidden: false,
    quote: 0n, reserve: 0n, real: 0n, done: false, graduatedAt: graduations.get(address) ?? null,
    lastTradeAt: null, trades: [], holders: null,
  }
  tokens.set(address, t)
  byCurve.set(t.curve, t)
  stale.add(t)
  return t
}

function addTrade(t, l) {
  const buy = l.topics[0] === TOPIC.buy
  const sender = addr(l.topics[1])
  const x = {
    block: Number(l.blockNumber), li: Number(l.logIndex), tx: l.transactionHash, at: Number(l.blockTimestamp) * 1000,
    token: t, buy, trader: sender === ROUTER ? addr(l.topics[2]) : sender,
    quote: word(l.data, buy ? 0 : 1), amount: word(l.data, buy ? 1 : 0),
    // The last two words are the fees in ETH: the venue's 1%, then the creator's (each launch sets its own, 1% to 3%
    // seen). A buy's quote is the ETH paid, fees inside it; a sell's is the ETH received, after both fees.
    fee: word(l.data, 3),
  }
  x.gross = buy ? x.quote : x.quote + word(l.data, 2) + x.fee
  trades.push(x)
  t.trades.push(x)
  t.lastTradeAt = Math.max(t.lastTradeAt ?? 0, x.at)
  stale.add(t)
}

// Logs of a block range, in chain order.
function apply(logs) {
  for (const l of logs) {
    const from = l.address.toLowerCase()
    const topic = l.topics[0]
    if (from === FACTORY && topic === TOPIC.launched) addLaunch(l)
    else if (from === INSTANT_FACTORY && topic === TOPIC.instant) addInstant(l)
    else if (from === FACTORY && topic === TOPIC.graduated) {
      const at = Number(l.blockTimestamp) * 1000
      const t = tokens.get(addr(l.topics[1]))
      graduations.set(addr(l.topics[1]), at)
      if (t) {
        t.graduatedAt = at
        stale.add(t)
      }
    } else if (topic === TOPIC.buy || topic === TOPIC.sell) {
      const t = byCurve.get(from) ?? unarchive(from)
      if (t) addTrade(t, l)
    } else if (from === PM && topic === TOPIC.swap) {
      swapCount.set(l.topics[1], (swapCount.get(l.topics[1]) ?? 0) + 1)
      addSwap(l)
    } else if (from === PM && topic === TOPIC.init) {
      addCandidate(l)
      addInstantPool(l)
    }
  }
}

// An instant launch, shaped like a curve launch on its pool from birth (graduated, with no graduation), so card(),
// trade() and holders() serve it. Its name is read with the other launches' (refresh), its pool comes from the pool
// manager's Initialize log, its trades from that pool (instantTrades).
function addInstant(l) {
  const address = addr(l.topics[1])
  if (instants.has(address)) return
  const t = {
    address, curve: INSTANT_FACTORY, creator: addr(l.topics[2]), block: Number(l.blockNumber), launchedAt: Number(l.blockTimestamp) * 1000,
    threshold: 0n, name: null, symbol: null, logoSrc: null, supply: 10n ** 27n, hidden: false,
    quote: 0n, reserve: 0n, real: 0n, done: true, graduatedAt: null,
    lastTradeAt: null, trades: [], holders: null, instant: true, pool: null, sqrt: 0n, sqrtBlock: 0,
  }
  instants.set(address, t)
  if (poolOf.has(address)) link(t, poolOf.get(address))
}

// A native-ETH pool on the venue's hook: an instant launch's own (a graduated curve launch's pool has no instant).
const isInstantPool = (l) => l.topics[2] === pad32(ZERO) && '0x' + l.data.slice(2 + 64 * 2 + 24, 2 + 64 * 3) === HOOK
// An instant launch and its pool, from the pool's Initialize log; its opening price stands until the first swap.
function link(t, init) {
  t.pool = init.topics[1]
  instantPools.set(t.pool, t)
  if (!t.sqrtBlock) [t.sqrt, t.sqrtBlock] = [word(init.data, 3), Number(init.blockNumber)]
}
function addInstantPool(l) {
  if (!isInstantPool(l)) return
  const token = addr(l.topics[3])
  poolOf.set(token, l)
  if (instants.has(token)) link(instants.get(token), l)
}

// Name, symbol, logo and supply of launches not read yet. A launch without a symbol, or one copying a blocked word,
// is hidden.
async function readMeta(fresh) {
  const meta = await calls(fresh.flatMap((t) => [SEL.name, SEL.symbol, SEL.logo, SEL.totalSupply].map((s) => [t.address, s])))
  fresh.forEach((t, i) => {
    const [n, s, logo, supply] = meta.slice(i * 4, i * 4 + 4)
    t.name = clean(text(n), 48)
    t.symbol = clean(text(s), 20)
    t.logoSrc = logoSource(text(logo))
    if (supply?.length >= 66 && word(supply, 0) > 0n) t.supply = word(supply, 0)
    t.hidden = !t.symbol || isHiddenCopy(t.name, t.symbol)
  })
}

// What an instant launch needs before its first answer: its name, and its pool if the start-up read missed it (the
// launch transaction opened it with the venue's hook).
async function instantReady(t) {
  if (t.name === null) await readMeta([t])
  if (t.pool) return
  const near = head - t.block <= 2_000 // the wide node can trail the tip
  const logs = await rpc(near ? LOGS_RPC : WIDE_RPC, 'eth_getLogs', [{ address: PM, fromBlock: hex(t.block), toBlock: hex(t.block), topics: [TOPIC.init, null, pad32(ZERO), pad32(t.address)] }])
  const init = logs.find(isInstantPool)
  if (init) link(t, init)
}

// Names for new launches, curve reserves for curve launches that traded. Failures stay stale and retry next round.
async function refresh() {
  const list = [...stale]
  if (!list.length) return
  await readMeta(list.filter((t) => t.name === null))
  const curves = list.filter((t) => !t.instant)
  const state = await calls(curves.flatMap((t) => [SEL.getReserves, SEL.realQuoteReserve, SEL.graduated].map((s) => [t.curve, s])))
  curves.forEach((t, i) => {
    const [r, real, g] = state.slice(i * 3, i * 3 + 3)
    if (r?.length >= 130) {
      t.quote = word(r, 0)
      t.reserve = word(r, 1)
    }
    if (real?.length >= 66) t.real = word(real, 0)
    if (g?.length >= 66) t.done = word(g, 0) === 1n
  })
  for (const t of list) stale.delete(t)
}

// An older launch, by its token or curve address: loaded when its curve trades or someone asks for it.
function unarchive(address) {
  const l = archive.get(address)
  return l ? addLaunch(l) : null
}

// The public node's logs carry no time (blockTimestamp 0x0), so it is interpolated between block times sampled every
// 25k blocks (~45 min), which keeps it within about a minute.
const anchors = [] // [block, seconds], ascending
async function sampleTimes(from, to) {
  const blocks = []
  for (let b = from; b < to; b += 25_000) blocks.push(b)
  blocks.push(to)
  for (let i = 0; i < blocks.length; i += 20) {
    const json = await post(LOGS_RPC, blocks.slice(i, i + 20).map((b, id) => ({ jsonrpc: '2.0', id, method: 'eth_getBlockByNumber', params: [hex(b), false] })))
    for (const a of Array.isArray(json) ? json : []) if (a.result) anchors.push([Number(a.result.number), Number(a.result.timestamp)])
  }
  anchors.sort((x, y) => x[0] - y[0])
}
function timeOf(block) {
  const i = anchors.findIndex(([b]) => b >= block)
  const [b0, t0] = anchors[Math.max(0, (i < 0 ? anchors.length : i) - 1)]
  const [b1, t1] = anchors[i < 0 ? anchors.length - 1 : i]
  return Math.round(t0 + (block - b0) * (b1 > b0 ? (t1 - t0) / (b1 - b0) : BLOCK_S))
}

async function backfill() {
  const [a, b] = await Promise.all([rpc(LOGS_RPC, 'eth_blockNumber', []), rpc(WIDE_RPC, 'eth_blockNumber', [])])
  head = Math.min(Number(a), Number(b)) // the wide node can trail by a few blocks
  // The factory's graduations and launches of the last ~12 days (wide ranges take one topic per query). Launches of
  // the last 3 days load now, older ones go to the archive.
  const factory = []
  for (const [address, topic] of [[FACTORY, TOPIC.graduated], [FACTORY, TOPIC.launched], [INSTANT_FACTORY, TOPIC.instant]]) {
    for (let from = head - WIDE_SPAN; from <= head; from += 2_000_000) {
      factory.push(...(await rpc(WIDE_RPC, 'eth_getLogs', [{ address, fromBlock: hex(from), toBlock: hex(Math.min(head, from + 1_999_999)), topics: [topic] }])))
      await sleep(1_000)
    }
  }
  await sampleTimes(head - WIDE_SPAN, head)
  for (const l of factory) if (!Number(l.blockTimestamp)) l.blockTimestamp = hex(timeOf(Number(l.blockNumber)))
  const since = Date.now() - LAUNCH_DAYS * 24 * HOUR
  for (const l of factory) {
    if (l.topics[0] === TOPIC.instant) addInstant(l)
    else if (l.topics[0] === TOPIC.graduated) graduations.set(addr(l.topics[1]), Number(l.blockTimestamp) * 1000)
    else if (Number(l.blockTimestamp) * 1000 >= since) addLaunch(l)
    else archive.set(addr(l.topics[1]), l).set(addr(l.topics[2]), l)
  }
  // Every instant launch's pool, from the pool manager's Initialize logs of native-ETH pools (a query answers at most
  // 10,000 logs: halve and retry).
  for (let from = head - WIDE_SPAN, span = 2_000_000; from <= head; ) {
    const to = Math.min(head, from + span - 1)
    try {
      for (const l of await rpc(WIDE_RPC, 'eth_getLogs', [{ address: PM, fromBlock: hex(from), toBlock: hex(to), topics: [TOPIC.init, null, pad32(ZERO)] }])) addInstantPool(l)
      from = to + 1
    } catch (e) {
      if (span <= 50_000) throw e
      span = Math.floor(span / 2)
    }
    await sleep(1_000)
  }
  const windows = []
  for (let from = head - Math.round((TRADE_HOURS * 3_600) / BLOCK_S); from <= head; from += 2_000) windows.push(from)
  const pages = await each(windows, 4, (from) => rpc(LOGS_RPC, 'eth_getLogs', [{ fromBlock: hex(from), toBlock: hex(Math.min(head, from + 1_999)), topics: [[TOPIC.buy, TOPIC.sell]] }]))
  apply(pages.flat())
  await refresh()
}

async function follow() {
  for (;;) {
    try {
      tip = Number(await rpc(LOGS_RPC, 'eth_blockNumber', []))
      while (head < tip) {
        const to = Math.min(tip, head + 2_000)
        const range = { fromBlock: hex(head + 1), toBlock: hex(to) }
        // Every v4 swap of the chain comes along (a dozen a round): the tracked pools' own feed every pool's count, and
        // an instant pool's, with the hook's fee logs and its token's transfers, are its launch's trades. All is read
        // before anything is applied, so a failed read retries the round without counting a trade twice.
        const logs = await rpc(LOGS_RPC, 'eth_getLogs', [{ ...range, topics: [[TOPIC.launched, TOPIC.buy, TOPIC.sell, TOPIC.graduated, TOPIC.swap, TOPIC.init, TOPIC.instant, TOPIC.fee]] }])
        const moved = swappedInstants(logs)
        const transfers = moved.length ? await rpc(LOGS_RPC, 'eth_getLogs', [{ ...range, address: moved, topics: [TOPIC.transfer] }]) : []
        const n = trades.length
        apply(logs)
        addInstantTrades(instantTrades(logs, transfers))
        if (trades.length > n) trades.push(...trades.splice(n).sort(byChain)) // the round's curve and pool trades, in chain order
        head = to
      }
      priceEth()
      syncedAt = Date.now()
      await refresh()
    } catch (e) {
      console.error(new Date().toISOString(), 'follow:', e.message)
    }
    await sleep(2_000)
  }
}

// ---------- ETH, from the chain's own pools ----------
// ETH/USD, big ETH trades, ETH flow and depth are read off the chain: the TRACKED busiest pools on the v4 pool manager
// that pair ETH or WETH with USDG (a dollar stablecoin, 6 decimals; ETH and WETH both sort below it, so they are
// currency0). Only pools that use the standard pool maths count: a hook with any of flag bits 0-3 takes over swaps,
// and its pool price says nothing. Candidates come from the manager's Initialize logs (cache/pools.json, then the
// follow loop adds new ones); the set is picked by swaps in the last ~10 min at start and re-picked every 6 h from
// the follow loop's counts. Each Swap log carries the pool's new price and in-range liquidity, so nothing else is read.
const PM = '0x8366a39cc670b4001a1121b8f6a443a643e40951'
const USDG = '0x5fc5360d0400a0fd4f2af552add042d716f1d168'
const WETH = '0x0bd7d308f8e1639fab988df18a8011f41eacad73'
const TRACKED = 5
const POOLS_FILE = new URL('./cache/pools.json', import.meta.url)
const pad32 = (a) => '0x' + a.slice(2).padStart(64, '0')
const QUOTES = new Map([[pad32(ZERO), 'ETH'], [pad32(WETH), 'WETH']])

const candidates = new Map() // pool id -> { id, eth: 'ETH' | 'WETH', fee, hooks }
let scannedTo = 0
let pools = [] // the tracked ones: { id, eth, fee, hooks, sqrt, liq, at }
const swapCount = new Map() // pool id -> swaps seen by the follow loop since the last pick
let ethSwaps = [] // last 24 h on the tracked pools, chain order
let ethMinutes = [] // [ms, price], one a minute, 24 h
let gas = { at: 0, gwei: 0, swapGas: 0, buyGas: 0 }
let gasMinutes = [] // [ms, gwei], one a minute, 24 h

const signed = (data, i) => {
  const v = word(data, i)
  return v >= 2n ** 255n ? v - 2n ** 256n : v
}
// ETH's price in USDG from a pool's sqrtPriceX96 (18 decimals against 6).
const priceOf = (sqrt) => (Number(sqrt) / 2 ** 96) ** 2 * 1e12
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b)
  return s.length ? s[Math.floor((s.length - 1) / 2)] : 0
}

function addCandidate(l) {
  const eth = QUOTES.get(l.topics[2])
  if (!eth || l.topics[3] !== pad32(USDG)) return
  const hooks = '0x' + l.data.slice(2 + 64 * 2 + 24, 2 + 64 * 3)
  if (BigInt(hooks) & 15n) return
  candidates.set(l.topics[1], { id: l.topics[1], eth, fee: Number(word(l.data, 0)), hooks })
}

// A Swap log of a tracked pool. amount0 > 0 means the pool paid ETH out: an ETH buy.
function addSwap(l) {
  const p = pools.find((x) => x.id === l.topics[1])
  if (!p) return
  const a0 = signed(l.data, 0)
  const a1 = signed(l.data, 1)
  p.sqrt = word(l.data, 2)
  p.liq = word(l.data, 3)
  p.at = Number(l.blockTimestamp) * 1000
  ethSwaps.push({
    block: Number(l.blockNumber), li: Number(l.logIndex), tx: l.transactionHash, at: p.at, pool: p.id, buy: a0 > 0n,
    eth: Number(a0 < 0n ? -a0 : a0) / 1e18, usd: Number(a1 < 0n ? -a1 : a1) / 1e6, price: priceOf(p.sqrt),
  })
}

// The median price of the tracked pools that traded in the last 10 min; the last one stands until then.
function priceEth() {
  const live = pools.filter((p) => p.sqrt && Date.now() - p.at < 10 * 60_000).map((p) => priceOf(p.sqrt))
  if (live.length) ethUsd = median(live)
}

// Candidates from the Initialize logs since the last scan (from block 0 the first time, then cached).
async function scanPools() {
  try {
    const c = JSON.parse(readFileSync(POOLS_FILE, 'utf8'))
    scannedTo = c.scannedTo
    for (const p of c.pools) candidates.set(p.id, p)
  } catch {}
  const to = head - 50 // the wide node can trail the tip; the follow loop sees the rest
  for (const quote of QUOTES.keys()) {
    for (let from = scannedTo + 1; from <= to; from += WIDE_SPAN) {
      const logs = await rpc(WIDE_RPC, 'eth_getLogs', [{ address: PM, fromBlock: hex(from), toBlock: hex(Math.min(to, from + WIDE_SPAN - 1)), topics: [TOPIC.init, null, quote, pad32(USDG)] }])
      for (const l of logs) addCandidate(l)
      await sleep(1_000)
    }
  }
  scannedTo = to
  writeFileSync(POOLS_FILE, JSON.stringify({ scannedTo, pools: [...candidates.values()] }))
}

// The tracked set: the candidates with the most swaps, counted over the last ~10 min (start) or by the follow loop.
async function pickPools(counts) {
  if (!counts) {
    counts = new Map()
    for (let to = head; to > head - 5_500; to -= 2_000) {
      const logs = await rpc(LOGS_RPC, 'eth_getLogs', [{ address: PM, fromBlock: hex(to - 1_999), toBlock: hex(to), topics: [TOPIC.swap] }])
      for (const l of logs) counts.set(l.topics[1], (counts.get(l.topics[1]) ?? 0) + 1)
    }
  }
  const top = [...counts].filter(([id]) => candidates.has(id)).sort((a, b) => b[1] - a[1]).slice(0, TRACKED).map(([id]) => id)
  if (!top.length) return
  const added = top.filter((id) => !pools.some((p) => p.id === id))
  pools = top.map((id) => pools.find((p) => p.id === id) ?? { ...candidates.get(id), sqrt: 0n, liq: 0n, at: 0 })
  if (added.length) await backfillSwaps(added)
}

// The last 24 h of swaps on some pools, from the wide node (a query returns at most 10,000 logs: halve and retry).
async function backfillSwaps(ids) {
  const got = []
  let span = 90_000
  for (let from = head - Math.round((TRADE_HOURS * 3_600) / BLOCK_S); from <= head; ) {
    const to = Math.min(head, from + span - 1)
    try {
      got.push(...(await rpc(WIDE_RPC, 'eth_getLogs', [{ address: PM, fromBlock: hex(from), toBlock: hex(to), topics: [TOPIC.swap, ids] }])))
      from = to + 1
    } catch (e) {
      if (span <= 2_000) throw e
      span = Math.floor(span / 2)
    }
    await sleep(500)
  }
  for (const l of got) if (!Number(l.blockTimestamp)) l.blockTimestamp = hex(timeOf(Number(l.blockNumber)))
  got.sort((a, b) => Number(a.blockNumber) - Number(b.blockNumber) || Number(a.logIndex) - Number(b.logIndex))
  const seen = new Set(ethSwaps.map((x) => x.tx + x.li))
  // Old logs only fill the history: a pool's state stays the newest one it has.
  const keep = new Map(pools.map((p) => [p.id, [p.sqrt, p.liq, p.at]]))
  for (const l of got) if (!seen.has(l.transactionHash + Number(l.logIndex))) addSwap(l)
  for (const p of pools) {
    const [sqrt, liq, at] = keep.get(p.id)
    if (at > p.at) [p.sqrt, p.liq, p.at] = [sqrt, liq, at]
  }
  ethSwaps.sort((a, b) => a.block - b.block || a.li - b.li)
  priceEth()
  // A minute's price is its last swap's; minutes without one keep the minute before.
  const byMinute = new Map()
  for (const x of ethSwaps) byMinute.set(Math.floor(x.at / 60_000) * 60_000, x.price)
  let last = ethSwaps[0]?.price ?? ethUsd
  ethMinutes = []
  for (let m = Math.floor((Date.now() - 24 * HOUR) / 60_000) * 60_000; m <= Date.now(); m += 60_000) ethMinutes.push([m, (last = byMinute.get(m) ?? last)])
}

// Gas: the price now, and what the newest swaps on the tracked pools and the newest launch buys used.
async function sampleGas() {
  const txs = (list) => [...new Set(list.slice(-40).map((x) => x.tx))].slice(-6)
  const swapTx = txs(ethSwaps)
  const buyTx = txs(trades.filter((x) => x.buy && !x.token.instant)) // a curve buy
  const json = await post(LOGS_RPC, [{ jsonrpc: '2.0', id: 0, method: 'eth_gasPrice', params: [] },
    ...[...swapTx, ...buyTx].map((h, i) => ({ jsonrpc: '2.0', id: i + 1, method: 'eth_getTransactionReceipt', params: [h] }))])
  const by = new Map((Array.isArray(json) ? json : []).map((a) => [a.id, a.result]))
  const used = (from, n) => median(Array.from({ length: n }, (_, i) => Number(by.get(from + i + 1)?.gasUsed ?? 0)).filter((g) => g > 0))
  const gwei = Number(by.get(0) ?? 0) / 1e9
  if (gwei) gas = { at: Date.now(), gwei, swapGas: used(0, swapTx.length) || gas.swapGas, buyGas: used(swapTx.length, buyTx.length) || gas.buyGas }
}

// Once a minute: the price and gas samples, and every 6 h a fresh pick of the tracked pools.
let pickedAt = Date.now()
async function minute() {
  const now = Date.now()
  // A block time every ~10 min while caught up, so logs from the wide node (they carry none) date right after start.
  if (head >= tip && head - (anchors.at(-1)?.[0] ?? 0) > 5_000) anchors.push([head, Math.floor(now / 1000)])
  ethMinutes.push([now, ethUsd])
  await sampleGas().catch((e) => console.error(new Date().toISOString(), 'gas:', e.message))
  if (gas.gwei) gasMinutes.push([now, gas.gwei])
  const cut = now - 24 * HOUR
  ethMinutes = ethMinutes.filter(([t]) => t >= cut)
  gasMinutes = gasMinutes.filter(([t]) => t >= cut)
  if (now - pickedAt > 6 * HOUR) {
    pickedAt = now
    await pickPools(new Map(swapCount)).catch((e) => console.error(new Date().toISOString(), 'pools:', e.message))
    swapCount.clear()
  }
}

function prune() {
  const cut = Date.now() - TRADE_HOURS * HOUR
  if (ethSwaps[0]?.at < cut) ethSwaps = ethSwaps.filter((x) => x.at >= cut)
  for (const t of instants.values()) if (t.trades[0]?.at < cut) t.trades = t.trades.filter((x) => x.at >= cut)
  if (!trades.length || trades[0].at >= cut) return
  trades = trades.filter((x) => x.at >= cut)
  for (const t of tokens.values()) if (t.trades[0]?.at < cut) t.trades = t.trades.filter((x) => x.at >= cut)
}

// ---------- logos ----------
// Served from here, so a page never waits on a creator's image host or a busy IPFS gateway: fetched once per launch,
// raster images only, at most 2 MB, kept on disk. Only public https hosts, redirects included. The bytes pass through
// as they came: nothing here decodes a creator's image, so a bigger one stays out rather than being shrunk on this host.
const LOGO_DIR = new URL('./cache/logos/', import.meta.url)
const GATEWAYS = ['https://4everland.io/ipfs/', 'https://gateway.pinata.cloud/ipfs/', 'https://ipfs.io/ipfs/']
const RASTER = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif' }
const TYPE = Object.fromEntries(Object.entries(RASTER).map(([k, v]) => [v, k]))
const MAX_LOGO = 2_000_000
mkdirSync(LOGO_DIR, { recursive: true })
const logoFiles = new Map(readdirSync(LOGO_DIR).map((f) => [f.split('.')[0], f])) // address -> file name
const logoFailed = new Map() // address -> when its last fetch failed
const logoJobs = new Map() // address -> fetch in flight
let slots = 6

// A link only for a logo already on disk, so a page never asks for an image that fails. An unknown one is fetched in
// the background (logo() skips one that failed in the last 10 minutes) and linked from the next answer.
const imageOf = (t) => {
  if (logoFiles.has(t.address)) return `${PUBLIC_URL}/logo/${t.address}`
  if (t.logoSrc) logo(t).catch(() => {})
  return null
}

// A creator picks the URL, so it must not reach this machine or its network: https by name (a name that resolves into a
// private network cannot show a certificate for itself), or plain http to a public IPv4 address on the default port.
// Names over plain http stay out: nothing stops one from resolving to a router at home.
function publicHost(url) {
  try {
    const u = new URL(url) // canonical form: 0x7f.1 and 2130706433 both read 127.0.0.1 here
    if (u.protocol === 'https:') return !/^(localhost|[\d.]+|\[.*\])$|\.(local|internal|localhost)$/i.test(u.hostname)
    const ip = u.protocol === 'http:' && !u.port && u.hostname.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/)
    if (!ip) return false
    const [a, b] = [Number(ip[1]), Number(ip[2])]
    return !(a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b < 32) || (a === 192 && (b === 168 || b === 0)) || (a === 198 && (b === 18 || b === 19)))
  } catch {
    return false
  }
}

async function fetchImage(url) {
  for (let hop = 0; hop < 4; hop++) {
    if (!publicHost(url)) return null
    const res = await fetch(url, { redirect: 'manual', headers: { 'user-agent': HEADERS['user-agent'], accept: 'image/*' }, signal: AbortSignal.timeout(15_000) })
    const next = res.headers.get('location')
    if (res.status >= 300 && res.status < 400 && next) {
      url = new URL(next, url).href
      continue
    }
    const ext = RASTER[(res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()]
    if (!res.ok || !ext || Number(res.headers.get('content-length') ?? 0) > MAX_LOGO) {
      await res.body?.cancel().catch(() => {})
      return null
    }
    const chunks = []
    let size = 0
    for await (const c of res.body) {
      size += c.length
      if (size > MAX_LOGO) return null
      chunks.push(c)
    }
    return { ext, body: Buffer.concat(chunks) }
  }
  return null
}

async function logo(t) {
  if (logoFiles.has(t.address)) return logoFiles.get(t.address)
  if (!t.logoSrc || Date.now() - (logoFailed.get(t.address) ?? 0) < 10 * 60_000) return null
  if (!logoJobs.has(t.address)) {
    logoJobs.set(t.address, (async () => {
      while (slots === 0) await sleep(100)
      slots--
      try {
        const urls = t.logoSrc.startsWith('ipfs://') ? GATEWAYS.map((g) => g + t.logoSrc.slice(7)) : [t.logoSrc]
        for (const url of urls) {
          const img = await fetchImage(url).catch(() => null)
          if (!img) continue
          const name = `${t.address}.${img.ext}`
          writeFileSync(new URL(name, LOGO_DIR), img.body)
          logoFiles.set(t.address, name)
          return name
        }
        logoFailed.set(t.address, Date.now())
        return null
      } finally {
        slots++
        logoJobs.delete(t.address)
      }
    })())
  }
  return logoJobs.get(t.address)
}

// ---------- answers ----------

const eth = (wei) => Number(wei) / 1e18
const usd = (n) => Math.round(n * 100) / 100
const round2 = usd

// USDG it takes to lift ETH 1% in a pool, and ETH (in USD) to drop it 1%, with the pool's in-range liquidity; a
// position that ends inside that 1% makes the real figure smaller, so it reads "about".
function depth(p) {
  const sp = Number(p.sqrt) / 2 ** 96
  const L = Number(p.liq)
  const up = (L * sp * (Math.sqrt(1.01) - 1)) / 1e6
  const downEth = (L * (1 / (sp * Math.sqrt(0.99)) - 1 / sp)) / 1e18
  return { up: usd(up), down: usd(downEth * priceOf(p.sqrt)) }
}
const shown = (t) => t.name !== null && !t.hidden
const graduated = (t) => t.done || t.graduatedAt !== null

function progressBps(t) {
  if (graduated(t)) return 10_000
  return t.threshold > 0n ? Math.min(10_000, Number((t.real * 10_000n) / t.threshold)) : 0
}

// A trade's creator fee as a share of its gross ETH, in basis points: the launch's own fee rate.
const feeBps = (x) => Number((x.fee * 10_000n + x.gross / 2n) / x.gross)

// An instant launch's market cap in ETH from its pool's price: the token is currency1, so (sqrtPriceX96 / 2^96)^2
// is tokens per ETH (both 18 decimals).
const poolCapEth = (supply, sqrt) => (eth(supply) * 2 ** 192) / Number(sqrt) ** 2

function card(t, now) {
  const hour = t.trades.filter((x) => x.at >= now - HOUR)
  const bps = progressBps(t)
  const last = t.trades.at(-1)
  return {
    address: t.address,
    name: t.name,
    symbol: t.symbol,
    imageUrl: imageOf(t),
    creator: t.creator,
    launchedAt: t.launchedAt,
    lastTradeAt: t.lastTradeAt,
    swaps24h: t.trades.length,
    traders1h: new Set(hour.map((x) => x.trader)).size,
    buyers1h: new Set(hour.filter((x) => x.buy).map((x) => x.trader)).size,
    volume1hUsd: usd(hour.reduce((s, x) => s + eth(x.quote), 0) * ethUsd),
    volume24hUsd: usd(t.trades.reduce((s, x) => s + eth(x.quote), 0) * ethUsd),
    creatorFees24hUsd: usd(t.trades.reduce((s, x) => s + eth(x.fee), 0) * ethUsd),
    creatorFeeBps: last && last.gross > 0n ? feeBps(last) : null,
    marketCapUsd: !ethUsd ? null : t.instant ? (t.sqrt ? usd(poolCapEth(t.supply, t.sqrt) * ethUsd) : null)
      : graduated(t) || !t.reserve ? null : usd(eth((t.quote * t.supply) / t.reserve) * ethUsd),
    graduation: { stage: graduated(t) ? 'graduated' : bps >= 5_000 ? 'graduating' : 'new', progressBps: bps, graduatedAt: t.graduatedAt },
    instant: !!t.instant, // opened straight into its own pool: no curve, never a graduation
  }
}

const trade = (x) => ({ at: x.at, txHash: x.tx, trader: x.trader, isBuy: x.buy, eth: eth(x.quote), usd: usd(eth(x.quote) * ethUsd), amount: eth(x.amount) })

const int = (s, d, lo, hi) => Math.min(hi, Math.max(lo, Number.parseInt(s ?? '', 10) || d))
const SORTS = {
  new: (c) => c.launchedAt,
  progress: (c) => c.graduation.progressBps,
  graduated: (c) => c.graduation.graduatedAt ?? 0,
  trending: (c) => c.volume1hUsd,
  fees: (c) => c.creatorFees24hUsd,
}

function list(q, only = () => true) {
  const sort = q.get('sort') ?? 'new'
  const stage = q.get('stage')
  if (!SORTS[sort]) return [400, { error: 'sort is new, progress, graduated, trending or fees' }]
  const limit = int(q.get('limit'), 50, 1, 100)
  const page = int(q.get('page'), 1, 1, 1000)
  const now = Date.now()
  let cards = [...tokens.values(), ...instants.values()].filter((t) => shown(t) && only(t)).map((t) => card(t, now))
  // A stage, and a graduation, belong to a curve: an instant launch never had one.
  if (stage || sort === 'graduated') cards = cards.filter((c) => !c.instant)
  if (stage) cards = cards.filter((c) => c.graduation.stage === stage)
  if (sort === 'graduated') cards = cards.filter((c) => c.graduation.stage === 'graduated')
  cards.sort((a, b) => SORTS[sort](b) - SORTS[sort](a) || b.launchedAt - a.launchedAt)
  return [200, { tokens: cards.slice((page - 1) * limit, page * limit), total: cards.length, page, pages: Math.max(1, Math.ceil(cards.length / limit)) }]
}

// Balances from the token's Transfer events, read once and then only the new blocks (at most every 15 s).
async function scan(t) {
  const h = (t.holders ??= { block: t.block - 1, bal: new Map(), at: 0, busy: null })
  if (Date.now() - h.at <= 15_000) return h
  h.busy ??= (async () => {
    const to = head
    let span = WIDE_SPAN
    while (h.block < to) {
      const near = to - h.block <= 2_000
      const end = near ? to : Math.min(to - 50, h.block + span) // the wide node can trail the tip
      const url = near ? LOGS_RPC : WIDE_RPC
      let logs
      try {
        logs = await rpc(url, 'eth_getLogs', [{ address: t.address, fromBlock: hex(h.block + 1), toBlock: hex(end), topics: [TOPIC.transfer] }])
      } catch (e) {
        if (near || span <= 2_000) throw e
        span = Math.floor(span / 2) // a wide query answers at most 10,000 logs
        continue
      }
      for (const l of logs) {
        const v = word(l.data, 0)
        const from = addr(l.topics[1])
        const into = addr(l.topics[2])
        h.bal.set(from, (h.bal.get(from) ?? 0n) - v)
        h.bal.set(into, (h.bal.get(into) ?? 0n) + v)
      }
      h.block = end
    }
    h.at = Date.now()
  })().finally(() => (h.busy = null))
  await h.busy
  return h
}

const push = (map, k, v) => (map.get(k) ?? map.set(k, []).get(k)).push(v)
function byChain(a, b) {
  return a.block - b.block || a.li - b.li
}

// One instant launch's trades, from its pool's Swap logs and the hook's fee logs, priced like a curve trade: a buy's
// quote is the ETH paid with the fees inside it, a sell's the ETH received after them. Each keeps the pool's price
// after it (sqrtPriceX96), for the market cap.
function poolTrades(t, logs, transfers) {
  const fees = new Map() // tx -> [trade fee, creator fee] per swap, in log order
  const moves = new Map() // tx -> the token's transfers
  for (const l of logs) if (l.topics[0] === TOPIC.fee) push(fees, l.transactionHash, [word(l.data, 1), word(l.data, 2)])
  for (const l of transfers) push(moves, l.transactionHash, { from: addr(l.topics[1]), to: addr(l.topics[2]), v: word(l.data, 0) })
  const out = []
  for (const l of logs) {
    if (l.topics[0] !== TOPIC.swap) continue
    const a0 = signed(l.data, 0) // ETH, as the swapper sees it: below 0 paid in
    const a1 = signed(l.data, 1) // the token
    const buy = a1 > 0n
    const [cut, fee] = fees.get(l.transactionHash)?.shift() ?? [0n, 0n]
    const ethIn = a0 < 0n ? -a0 : a0
    const amount = buy ? a1 : -a1
    const block = Number(l.blockNumber)
    const x = {
      block, li: Number(l.logIndex), tx: l.transactionHash, at: (Number(l.blockTimestamp) || timeOf(block)) * 1000, token: t, buy,
      trader: traderOf(moves.get(l.transactionHash) ?? [], buy, amount) ?? addr(l.topics[2]),
      quote: buy ? ethIn + cut + fee : ethIn - cut - fee, amount, fee, sqrt: word(l.data, 2),
    }
    x.gross = buy ? x.quote : ethIn
    out.push(x)
  }
  return out
}

// The instant launches' trades in a batch of logs (Swap and fee logs of any pool) with their tokens' transfers.
function instantTrades(logs, transfers) {
  const byPool = new Map() // instant launch -> its pool's logs
  const moves = new Map() // token -> its transfers
  for (const l of logs) {
    const from = l.address.toLowerCase()
    const mine = (l.topics[0] === TOPIC.swap && from === PM) || (l.topics[0] === TOPIC.fee && from === HOOK)
    const t = mine && instantPools.get(l.topics[1])
    if (t) push(byPool, t, l)
  }
  for (const l of transfers) push(moves, l.address.toLowerCase(), l)
  return [...byPool].flatMap(([t, ls]) => poolTrades(t, ls, moves.get(t.address) ?? []))
}

// The tokens of the instant pools that swapped in a batch of logs, pools the batch opens included.
function swappedInstants(logs) {
  const opened = new Map(logs.filter((l) => l.topics[0] === TOPIC.init && isInstantPool(l)).map((l) => [l.topics[1], addr(l.topics[3])]))
  const out = new Set()
  for (const l of logs) {
    if (l.topics[0] !== TOPIC.swap || l.address.toLowerCase() !== PM) continue
    const token = instantPools.get(l.topics[1])?.address ?? opened.get(l.topics[1])
    if (token) out.add(token)
  }
  return [...out]
}

// Trades newer than every one held: into their launch and into the list of all.
function addInstantTrades(xs) {
  for (const x of xs.sort(byChain)) {
    const t = x.token
    t.trades.push(x)
    trades.push(x)
    t.lastTradeAt = Math.max(t.lastTradeAt ?? 0, x.at)
    if (x.block >= t.sqrtBlock) [t.sqrt, t.sqrtBlock] = [x.sqrt, x.block]
    if (t.name === null) stale.add(t)
  }
}

// The instant trades of the 24 h before start, read while the API is already up (the follow loop has every newer one).
// Per 2,000 blocks: the hook's fee logs name the pools that traded (a launch inside the window adds its own: the
// opening buy pays no fee), then those pools' Swap logs and their tokens' transfers. A failed window waits and retries.
async function backfillInstants(until) {
  const t0 = Date.now()
  const windows = []
  for (let from = until - Math.round((TRADE_HOURS * 3_600) / BLOCK_S); from <= until; from += 2_000) windows.push(from)
  const got = (await each(windows, 2, async (from) => {
    const to = Math.min(until, from + 1_999)
    const range = { fromBlock: hex(from), toBlock: hex(to) }
    for (;;) {
      try {
        const fees = await rpc(LOGS_RPC, 'eth_getLogs', [{ ...range, address: HOOK, topics: [TOPIC.fee] }])
        const traded = new Set(fees.map((l) => instantPools.get(l.topics[1])).filter(Boolean))
        for (const t of instants.values()) if (t.pool && t.block >= from && t.block <= to) traded.add(t)
        if (!traded.size) return []
        const [swaps, transfers] = await Promise.all([
          rpc(LOGS_RPC, 'eth_getLogs', [{ ...range, address: PM, topics: [TOPIC.swap, [...traded].map((t) => t.pool)] }]),
          rpc(LOGS_RPC, 'eth_getLogs', [{ ...range, address: [...traded].map((t) => t.address), topics: [TOPIC.transfer] }]),
        ])
        return instantTrades([...swaps, ...fees], transfers)
      } catch (e) {
        console.error(new Date().toISOString(), 'instant backfill:', e.message)
        await sleep(10_000)
      }
    }
  })).flat().sort(byChain)
  // All older than what the follow loop added since: in front of each launch's own trades, then the list of all again
  // in chain order.
  const by = new Map()
  for (const x of got) push(by, x.token, x)
  for (const [t, xs] of by) {
    const last = xs.at(-1)
    t.trades = xs.concat(t.trades)
    t.lastTradeAt = Math.max(t.lastTradeAt ?? 0, last.at)
    if (last.block >= t.sqrtBlock) [t.sqrt, t.sqrtBlock] = [last.sqrt, last.block]
    if (t.name === null) stale.add(t)
  }
  trades = trades.concat(got).sort(byChain)
  instantsLoaded = true
  console.log(`instant trades of the last ${TRADE_HOURS} h: ${got.length} on ${by.size} launches, read in ${((Date.now() - t0) / 1000).toFixed(1)} s`)
}

// Who traded: the wallet the pool's tokens went to (a buy) or came from (a sell), followed through contracts that pass
// at least half of them on in the same transaction (routers, bots, the hook on an opening buy).
function traderOf(moves, buy, amount) {
  const near = (m) => (buy ? m.from : m.to)
  const far = (m) => (buy ? m.to : m.from)
  const first = moves.filter((m) => near(m) === PM)
  let m = first.find((x) => x.v === amount) ?? first.sort((a, b) => (b.v > a.v ? 1 : -1))[0]
  for (let hop = 0; m && hop < 5; hop++) {
    const next = moves.filter((x) => near(x) === far(m) && x.v * 2n >= m.v && far(x) !== PM && !BURNED.has(far(x))).sort((a, b) => (b.v > a.v ? 1 : -1))[0]
    if (!next) break
    m = next
  }
  return m ? far(m) : null
}

async function holders(t, limit) {
  const h = await scan(t)
  const pool = new Set([t.curve, ...POOL_HOLDERS])
  let inPool = 0n
  const people = []
  for (const [a, v] of h.bal) {
    if (v <= 0n || BURNED.has(a)) continue
    if (pool.has(a)) inPool += v
    else people.push({ a, v })
  }
  people.sort((x, y) => (y.v > x.v ? 1 : y.v < x.v ? -1 : 0))
  const pct = (v) => Number((v * 10_000_000n) / t.supply) / 100_000
  const creator = h.bal.get(t.creator) ?? 0n
  return {
    count: people.length,
    holders: people.slice(0, limit).map((x) => ({ address: x.a, pct: pct(x.v), isCreator: x.a === t.creator })),
    top10Pct: Math.round(people.slice(0, 10).reduce((s, x) => s + pct(x.v), 0) * 1000) / 1000,
    inPoolPct: pct(inPool),
    creatorPct: creator > 0n ? pct(creator) : 0,
  }
}

async function launch(address) {
  let t = tokens.get(address)
  if (!t && (t = unarchive(address))) await refresh()
  if (!t && (t = instants.get(address))) await instantReady(t)
  return t ?? null
}

const ROUTES = ['/health', '/api/stats', '/api/tokens', '/api/tokens/<address>', '/api/tokens/<address>/holders',
  '/api/tokens/<address>/trades', '/api/wallets/<address>/launches', '/api/swaps/recent', '/api/eth', '/api/eth/swaps',
  '/api/eth/flow', '/api/gas', '/logo/<address>']

async function route(path, q) {
  if (path === '/') return [200, { name: 'Argyro data API', chain: 'Robinhood Chain', site: 'https://argyro.io', routes: ROUTES }]
  if (!ready) return [503, { error: 'starting' }]
  const now = Date.now()
  if (path === '/health') {
    const behind = head >= tip ? (now - syncedAt) / 1000 : (tip - head) * BLOCK_S
    return [200, { ok: behind < 60, indexer: { block: head, behindSeconds: Math.round(behind) }, launches: tokens.size, instants: instants.size, instantTradesLoaded: instantsLoaded, trades: trades.length, ethPools: pools.length, ethSwaps: ethSwaps.length }]
  }
  if (path === '/api/stats') {
    const day = [...tokens.values(), ...instants.values()].filter(shown)
    return [200, {
      launched24h: day.filter((t) => t.launchedAt >= now - 24 * HOUR).length,
      graduated24h: day.filter((t) => (t.graduatedAt ?? 0) >= now - 24 * HOUR).length,
      swaps24h: trades.filter((x) => shown(x.token)).length,
      ethUsd,
    }]
  }
  if (path === '/api/tokens') return list(q)
  if (path === '/api/swaps/recent') {
    const limit = int(q.get('limit'), 50, 1, 200)
    const byCreator = q.get('by') === 'creator'
    const side = q.get('side')
    const rows = []
    for (let i = trades.length - 1; i >= 0 && rows.length < limit; i--) {
      const x = trades[i]
      if (!shown(x.token) || (byCreator && x.trader !== x.token.creator) || (side === 'buy' && !x.buy) || (side === 'sell' && x.buy)) continue
      rows.push({ ...trade(x), byCreator: x.trader === x.token.creator, token: { address: x.token.address, symbol: x.token.symbol, imageUrl: imageOf(x.token) } })
    }
    return [200, { swaps: rows }]
  }
  if (path === '/api/eth') {
    const ago = (ms) => ethMinutes.find(([t]) => t >= now - ms)?.[1]
    const pct = (p) => (p ? Math.round(((ethUsd - p) / p) * 10_000) / 100 : null)
    const hour = ethSwaps.filter((x) => x.at >= now - HOUR)
    const live = pools.filter((p) => p.sqrt && now - p.at < 10 * 60_000)
    const rows = pools.map((p) => {
      const d = p.sqrt ? depth(p) : { up: 0, down: 0 }
      return { id: p.id, eth: p.eth, fee: p.fee, hooks: p.hooks, price: p.sqrt ? round2(priceOf(p.sqrt)) : null, lastSwapAt: p.at || null,
        swaps1h: hour.filter((x) => x.pool === p.id).length, depthUpUsd: d.up, depthDownUsd: d.down }
    })
    return [200, {
      at: Math.max(0, ...pools.map((p) => p.at)), price: round2(ethUsd), change1hPct: pct(ago(HOUR)), change24hPct: pct(ago(24 * HOUR)),
      history: ethMinutes.filter(([t]) => t >= now - HOUR).map(([t, p]) => [t, round2(p)]),
      swaps1h: hour.length, volume1hUsd: usd(hour.reduce((s, x) => s + x.usd, 0)),
      depthUpUsd: usd(rows.filter((r) => live.some((p) => p.id === r.id)).reduce((s, r) => s + r.depthUpUsd, 0)),
      depthDownUsd: usd(rows.filter((r) => live.some((p) => p.id === r.id)).reduce((s, r) => s + r.depthDownUsd, 0)),
      pools: rows,
    }]
  }
  if (path === '/api/eth/swaps') {
    const limit = int(q.get('limit'), 50, 1, 200)
    const min = Math.max(0, Number(q.get('minusd') ?? q.get('minUsd')) || 0)
    const rows = []
    for (let i = ethSwaps.length - 1; i >= 0 && rows.length < limit; i--) {
      const x = ethSwaps[i]
      if (x.usd >= min) rows.push({ at: x.at, txHash: x.tx, pool: x.pool, isBuy: x.buy, eth: x.eth, usd: usd(x.usd), price: round2(x.price) })
    }
    return [200, { swaps: rows }]
  }
  if (path === '/api/eth/flow') {
    const minutes = int(q.get('minutes'), 15, 1, 240)
    const first = Math.floor((now - minutes * 60_000) / 60_000) * 60_000
    const bins = Array.from({ length: minutes + 1 }, (_, i) => ({ at: first + i * 60_000, buyUsd: 0, sellUsd: 0, buys: 0, sells: 0 }))
    for (let i = ethSwaps.length - 1; i >= 0 && ethSwaps[i].at >= first; i--) {
      const x = ethSwaps[i]
      const b = bins[Math.floor((x.at - first) / 60_000)]
      if (!b) continue
      if (x.buy) [b.buyUsd, b.buys] = [b.buyUsd + x.usd, b.buys + 1]
      else [b.sellUsd, b.sells] = [b.sellUsd + x.usd, b.sells + 1]
    }
    for (const b of bins) [b.buyUsd, b.sellUsd] = [usd(b.buyUsd), usd(b.sellUsd)]
    const sum = (k) => bins.reduce((s, b) => s + b[k], 0)
    return [200, { minutes: bins, buyUsd: usd(sum('buyUsd')), sellUsd: usd(sum('sellUsd')), buys: sum('buys'), sells: sum('sells') }]
  }
  if (path === '/api/gas') {
    const cost = (g) => ({ gas: g, eth: (g * gas.gwei) / 1e9, usd: Math.round(((g * gas.gwei) / 1e9) * ethUsd * 1e6) / 1e6 })
    return [200, {
      at: gas.at, gwei: gas.gwei, ethUsd: round2(ethUsd),
      swap: cost(gas.swapGas), launchBuy: cost(gas.buyGas), transfer: cost(21_000),
      history: gasMinutes.filter(([t]) => t >= now - HOUR),
    }]
  }
  let m = path.match(/^\/api\/tokens\/(0x[0-9a-f]{40})(\/holders|\/trades)?$/)
  if (m) {
    const t = await launch(m[1])
    if (!t || !shown(t)) return [404, { error: 'not a launch' }]
    if (!m[2]) return [200, card(t, now)]
    const limit = int(q.get('limit'), 20, 1, 200)
    if (m[2] === '/trades') return [200, { trades: t.trades.slice(-limit).reverse().map(trade) }]
    return [200, { ...(await holders(t, limit)), ...(t.instant && { instant: true }) }]
  }
  m = path.match(/^\/api\/wallets\/(0x[0-9a-f]{40})\/launches$/)
  if (m) {
    return list(q, (t) => t.creator === m[1])
  }
  return [404, { error: 'no such route' }]
}

function selftest() {
  // A failed check prints "Assertion failed" and makes the process exit with 1.
  const assert = (ok, msg) => ok || (console.error('Assertion failed: ' + msg), (process.exitCode = 1))
  const abi = (s) => {
    const b = Buffer.from(s).toString('hex')
    return '0x' + '20'.padStart(64, '0') + (b.length / 2).toString(16).padStart(64, '0') + b.padEnd(Math.ceil(b.length / 64) * 64 || 64, '0')
  }
  assert(text(abi('Lumenligula')) === 'Lumenligula', 'string decode')
  assert(text('0x') === null && text(null) === null, 'bad string')
  assert(clean('a\u202eb\u0007c', 10) === 'abc', 'clean')
  assert(logoSource('ipfs://QmTestCid123/x.png') === 'ipfs://QmTestCid123/x.png' && logoSource('https://ipfs.io/ipfs/QmTestCid123') === 'ipfs://QmTestCid123', 'logo ipfs')
  assert(logoSource('https://a.b/c.png') === 'https://a.b/c.png' && logoSource('http://a.b/c') === null && logoSource('https://a.b/c"') === null, 'logo https')
  assert(!publicHost('https://127.0.0.1/x') && !publicHost('https://localhost/x') && !publicHost('http://a.com/x') && !publicHost('https://[::1]/x') && publicHost('https://a.com/x.png'), 'public host')
  assert(publicHost('http://203.0.113.7/a.webp') && !publicHost('http://203.0.113.7:8080/a.webp') && !publicHost('http://192.168.1.1/a.png') &&
    !publicHost('http://10.0.0.2/a.png') && !publicHost('http://172.20.1.1/a.png') && !publicHost('http://169.254.169.254/a.png') &&
    !publicHost('http://100.64.0.1/a.png') && !publicHost('http://2130706433/a.png') && !publicHost('http://0x7f.1/a.png') && !publicHost('http://[::1]/a.png'), 'http only to public IPs')
  assert(logoSource('http://203.0.113.7/a.webp') === 'http://203.0.113.7/a.webp' && logoSource('data:image/svg+xml;base64,AAAA') === null, 'logo sources')
  anchors.push([100, 1000], [200, 1010])
  assert(timeOf(150) === 1005 && timeOf(100) === 1000 && timeOf(300) === 1021 && timeOf(0) === 989, 'block time')
  const moon = new Set([fnv1a('MOON')])
  assert(isHiddenCopy('Moon Cat', 'MCAT', moon) && isHiddenCopy('Cat', 'XMOONX', moon) && !isHiddenCopy('Mooncake', 'CAKE', moon) &&
    !isHiddenCopy('Moon', 'MOON', new Set()), 'blocklist')
  assert(addr('0x000000000000000000000000ABCDEF0000000000000000000000000000000001') === '0xabcdef0000000000000000000000000000000001', 'addr')
  const sq = (px) => BigInt(Math.round(Math.sqrt(px / 1e12) * 2 ** 96))
  assert(Math.abs(priceOf(sq(2000)) - 2000) < 1e-6, 'pool price')
  assert(signed('0x' + 'f'.repeat(64), 0) === -1n && signed('0x' + '0'.repeat(63) + '5', 0) === 5n, 'signed word')
  const d = depth({ sqrt: sq(2000), liq: 10n ** 17n })
  assert(d.up > 0 && d.down > 0 && Math.abs(d.up / d.down - 1) < 0.02, 'depth both ways')
  assert(median([3, 1, 2]) === 2 && median([4, 1, 3, 2]) === 2 && median([]) === 0, 'median')
  const t = { trades: [] }
  const words = (...xs) => '0x' + xs.map((x) => x.toString(16).padStart(64, '0')).join('')
  // A real sell of a 2% launch: ETH out 374965555631701 after the venue's 3865624284862 and the creator's 7731248569725.
  addTrade(t, { topics: [TOPIC.sell, '0x' + '0'.repeat(64)], blockNumber: '0x1', logIndex: '0x0', transactionHash: '0x', blockTimestamp: '0x1',
    data: words(3980130930716242300000n, 374965555631701n, 3865624284862n, 7731248569725n) })
  assert(t.trades[0].fee === 7731248569725n && feeBps(t.trades[0]) === 200, 'creator fee of a sell')
  addTrade(t, { topics: [TOPIC.buy, '0x' + '0'.repeat(64)], blockNumber: '0x1', logIndex: '0x1', transactionHash: '0x', blockTimestamp: '0x1',
    data: words(2000000000000000n, 358541489988117695642199n, 20000000000000n, 40000000000000n) })
  assert(feeBps(t.trades[1]) === 200 && t.trades[1].gross === 2000000000000000n, 'creator fee of a buy')
  // An instant pool, fees as on $ARGYRO's (1% trade fee, 2% creator fee): a buy whose tokens pass two routers (one keeps
  // a cut in tokens), and a sell paid through a router.
  const [R, R2, U, U2] = ['a', 'b', 'c', 'd'].map((c) => '0x' + c.repeat(40))
  const xfer = (tx, from, to, v) => ({ transactionHash: tx, topics: [TOPIC.transfer, pad32(from), pad32(to)], data: words(v) })
  const neg = (v) => 2n ** 256n - v
  const at = hex(Math.floor(Date.now() / 1000))
  const i = { trades: [], lastTradeAt: null }
  const [b, s] = poolTrades(i, [
    { transactionHash: '0x1', blockNumber: '0x2', logIndex: '0x0', blockTimestamp: at, topics: [TOPIC.swap, '0x', pad32(R)], data: words(neg(48_015_000_000_000_000n), 100n) },
    { transactionHash: '0x1', topics: [TOPIC.fee, '0x'], data: words(0n, 495_000_000_000_000n, 990_000_000_000_000n) },
    { transactionHash: '0x2', blockNumber: '0x3', logIndex: '0x0', blockTimestamp: at, topics: [TOPIC.swap, '0x', pad32(R)], data: words(10n ** 18n, neg(50n)) },
    { transactionHash: '0x2', topics: [TOPIC.fee, '0x'], data: words(0n, 10n ** 16n, 2n * 10n ** 16n) },
  ], [xfer('0x1', PM, R, 100n), xfer('0x1', R, U2, 1n), xfer('0x1', R, R2, 99n), xfer('0x1', R2, U, 99n), xfer('0x2', U, R, 50n), xfer('0x2', R, PM, 50n)])
  assert(b.buy && b.trader === U && b.quote === 49_500_000_000_000_000n && feeBps(b) === 200 && b.amount === 100n, 'instant buy')
  assert(!s.buy && s.trader === U && s.quote === 97n * 10n ** 16n && s.gross === 10n ** 18n && feeBps(s) === 200, 'instant sell')
  assert(traderOf([], true, 1n) === null, 'no transfers')
  // A batch of the follow loop: a pool opened in it is found before its launch is linked; only the pool manager's
  // swaps and the hook's fees of a linked pool make trades; the pool price makes the market cap.
  const sqrtOf = (tokensPerEth) => BigInt(Math.round(Math.sqrt(tokensPerEth) * 2 ** 96))
  assert(Math.abs(poolCapEth(10n ** 27n, sqrtOf(1.5e8)) - 1e9 / 1.5e8) < 1e-6, 'instant market cap')
  const [P, Q, T] = ['0x' + '1'.repeat(64), '0x' + '2'.repeat(64), '0x' + 'e'.repeat(40)]
  const init = { address: PM, topics: [TOPIC.init, P, pad32(ZERO), pad32(T)], data: words(0n, 200n, BigInt(HOOK)) }
  const swapP = { address: PM, transactionHash: '0x3', blockNumber: '0x4', logIndex: '0x1', blockTimestamp: at, topics: [TOPIC.swap, P, pad32(R)], data: words(neg(10n ** 16n), 5n, sqrtOf(1e8)) }
  const feeP = { address: HOOK, transactionHash: '0x3', topics: [TOPIC.fee, P], data: words(0n, 10n ** 14n, 2n * 10n ** 14n) }
  assert(swappedInstants([init, swapP, { ...swapP, topics: [TOPIC.swap, Q, pad32(R)] }]).join() === T, 'instant pools that swapped')
  const inst = { address: T, trades: [], pool: null, sqrtBlock: 0 }
  link(inst, { ...init, blockNumber: '0x2', data: words(0n, 200n, BigInt(HOOK), sqrtOf(1.5e8)) })
  assert(inst.pool === P && inst.sqrt === sqrtOf(1.5e8) && inst.sqrtBlock === 2, 'opening price of a pool')
  const xs = instantTrades([swapP, feeP, { ...swapP, topics: [TOPIC.swap, Q, pad32(R)] }, { ...feeP, address: R }],
    [{ address: T, transactionHash: '0x3', topics: [TOPIC.transfer, pad32(PM), pad32(U)], data: words(5n) }])
  assert(xs.length === 1 && xs[0].trader === U && xs[0].quote === 10n ** 16n + 3n * 10n ** 14n && xs[0].sqrt === sqrtOf(1e8), 'instant trades of a batch')
  instantPools.delete(P)
  console.log(process.exitCode ? 'selftest FAILED' : 'selftest passed')
}

if (process.argv.includes('--selftest')) {
  selftest()
} else {
  createServer(async (req, res) => {
    const u = new URL(req.url ?? '/', 'http://localhost')
    const m = req.method === 'GET' && ready && u.pathname.toLowerCase().match(/^\/logo\/(0x[0-9a-f]{40})$/)
    const t = m && (tokens.get(m[1]) ?? instants.get(m[1]))
    const file = t && shown(t) && (await logo(t).catch(() => null))
    if (file) {
      res.writeHead(200, {
        'content-type': TYPE[file.split('.').pop()], 'cache-control': 'public, max-age=604800, immutable',
        'access-control-allow-origin': '*', 'cross-origin-resource-policy': 'cross-origin', 'x-content-type-options': 'nosniff',
      })
      return res.end(readFileSync(new URL(file, LOGO_DIR)))
    }
    let status = 405
    let body = { error: 'GET only' }
    if (m) [status, body] = [404, { error: 'no logo' }]
    else if (req.method === 'GET') {
      try {
        ;[status, body] = await route(u.pathname.toLowerCase().replace(/\/+$/, '') || '/', u.searchParams)
      } catch (e) {
        ;[status, body] = [502, { error: 'chain read failed, try again' }]
        console.error(new Date().toISOString(), u.pathname, e.message)
      }
    }
    // s-maxage lets Cloudflare answer repeat reads for 5 s (with a Cloudflare cache rule), so a crowd of
    // visitors costs this machine one read per route per 5 s instead of one per visitor. Browsers keep nothing.
    res.writeHead(status, {
      'content-type': 'application/json', 'access-control-allow-origin': '*',
      'cache-control': status === 200 ? 'public, max-age=0, s-maxage=5' : 'no-store',
    })
    res.end(JSON.stringify(body))
  }).listen(PORT, HOST, () => console.log(`launch indexer on http://${HOST}:${PORT}, backfilling`))

  const t0 = Date.now()
  await backfill()
  await scanPools()
  await pickPools()
  await sampleGas().catch(() => {})
  ready = true
  console.log(`ready in ${((Date.now() - t0) / 1000).toFixed(1)} s: ${tokens.size} launches, ${instants.size} instant launches (${instantPools.size} pools), ${trades.length} trades, ${pools.length} ETH pools (${candidates.size} candidates), ${ethSwaps.length} ETH swaps, ETH $${ethUsd.toFixed(2)}`)
  // The instant launches of the last 3 days get their names in the follow loop's first rounds, and their trades of
  // the last 24 h in the background.
  for (const t of instants.values()) if (t.launchedAt >= Date.now() - LAUNCH_DAYS * 24 * HOUR) stale.add(t)
  backfillInstants(head).catch((e) => console.error(new Date().toISOString(), 'instant backfill:', e.message))
  setInterval(prune, 60_000)
  setInterval(() => minute().catch((e) => console.error(new Date().toISOString(), 'minute:', e.message)), 60_000)
  follow()
}
