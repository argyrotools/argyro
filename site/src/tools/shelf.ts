import { MATCH_OPEN, type ShelfMatch, type ToolMeta } from '../contracts.ts'
import { SHELF } from './registry.ts'

// Client-side search of the shelf: matches a sentence to tools by keywords, name and ask.
// Score = the weight of the sentence's words that match (keyword or name word 1, a word of the tool's own question
// 0.5) over the number of meaningful words (at least 2), plus 0.25 when the sentence names the tool, capped at 1.
// A sentence that is the tool's own question scores 1. A 0x address counts as the word "address" and comes back as
// the match's input. A sentence naming a coin a tool does not read (BTC to an ETH tool) keeps that tool under
// MATCH_OPEN. Returns the best matches first (MATCH_OPEN / MATCH_NEAR in contracts.ts), never a 0 score.

const STOP = new Set(('a an the is are was were be been am do does did to of in on at for from by with and or but if ' +
  'then than that this these those it its me my i you your we our us show tell give get what which who how when where ' +
  'why can could would should will there here any some all just now right please into about as so up also very want ' +
  'see know find let lets like look looking watch me').split(' '))

const SUFFIXES = ['ers', 'ing', 'ion', 'ies', 'es', 'ed', 'er', 's', 'e']

// buyers, buying, buys -> buy; graduating, graduation, graduate -> graduat; bidding -> bid.
export function stem(word: string): string {
  let w = word.toLowerCase()
  for (const s of SUFFIXES) {
    if (w.length - s.length >= 3 && w.endsWith(s)) {
      w = w.slice(0, -s.length) + (s === 'ies' ? 'y' : '')
      break
    }
  }
  return /([^aeiouls])\1$/.test(w) ? w.slice(0, -1) : w
}

const ADDRESS = /0x[0-9a-fA-F]{40}/
// The coins a sentence names: common tickers, plus their common names. A ticker that is
// also an English word (near, link, move) counts only typed in capitals or with a $.
const COINS = new Set(('0G 2Z AAVE ACE ADA AERO AIXBT ALGO ALT ANIME APE APEX APT AR ARB ASTER ATOM AVAX AVNT AXS AZTEC BABY BANANA BCH BERA BIGTIME BIO BLUR BNB BOME BONK BRETT BSV BTC CAKE CASHCAT CC CELO CFX CHIP COMP CRV DASH DOGE DOT DYDX DYM EIGEN ENA ENS ETC ETH ETHFI FARTCOIN FET FIL FLOKI FOGO GALA GAS GMT GMX GOAT GRAM GRASS GRIFFAIN HBAR HEMI HMSTR HYPE HYPER ICP IMX INIT INJ IO IOTA JTO JUP KAITO KAS LAYER LDO LINEA LINK LIT LTC LUNC MANTA ME MEGA MELANIA MEME MERL MET MINA MNT MON MOODENG MORPHO MOVE NEAR NEIRO NEO NIL NOT NXPC ONDO OP ORDI PAXG PENDLE PENGU PEPE PNUT POL POLYX POPCAT PROVE PUMP PURR PYTH RENDER RESOLV REZ RSR RUNE S SAGA SAND SEI SHIB SKR SKY SNX SOL SOPH SPX STABLE STBL STRK STX SUI SUPER SUSHI SYRUP TAO TIA TNSR TRB TRUMP TRX TURBO UMA UNI USELESS USUAL VIRTUAL VVV W WCT WIF WLD WLFI XAI XLM XMR XPL XRP XTEN YGG ZEC ZEN ZETA ZK ZORA ZRO').split(' '))
const WORDY = new Set(('ace algo alt anime ape apex apt ar atom aztec baby banana bigtime bio blur brett cake cc chip comp dash dot etc gala gas gmt goat gram grass hyper init io iota layer link lit me mega meme met mon move near neo nil not op prove pump purr render rune s saga sand sky super sushi syrup trump turbo uni useless usual virtual w zen zeta').split(' '))
const NAMES: Record<string, string> = { bitcoin: 'BTC', ethereum: 'ETH', ether: 'ETH', solana: 'SOL', dogecoin: 'DOGE' }

export function coinsIn(sentence: string): string[] {
  const out = new Set<string>()
  for (const [, dollar, t] of sentence.replace(ADDRESS, ' ').matchAll(/(\$?)\b([A-Za-z0-9]+)\b/g)) {
    const up = t.toUpperCase()
    if (NAMES[t.toLowerCase()]) out.add(NAMES[t.toLowerCase()])
    else if (COINS.has(up) && (dollar || (t === up ? t.length > 1 : !WORDY.has(t.toLowerCase())))) out.add(up)
  }
  return [...out]
}

const words = (text: string) => (text.toLowerCase().replace(/0x[0-9a-f]{40}/g, ' ').match(/[a-z0-9$][a-z0-9$'-]*/g) ?? [])
  .map((w) => w.replace(/^\$/, '').replace(/'s$/, ''))
const plain = (text: string) => words(text).join(' ')

type Entry = { tool: ToolMeta; terms: Map<string, number>; name: string[]; ask: string }
let index: Entry[] | undefined

function build(): Entry[] {
  return SHELF.map((tool) => {
    const terms = new Map<string, number>()
    const add = (w: string, weight: number) => {
      const s = stem(w)
      if (!STOP.has(w) && (terms.get(s) ?? 0) < weight) terms.set(s, weight)
    }
    for (const w of words(tool.ask)) add(w, 0.5)
    for (const k of tool.keywords) for (const w of k.split(' ')) add(w, 1)
    const name = words(tool.name).filter((w) => !STOP.has(w))
    for (const w of name) add(w, 1)
    return { tool, terms, name: name.map(stem), ask: plain(tool.ask) }
  })
}

export function searchShelf(sentence: string, limit = 3): ShelfMatch[] {
  index ??= build()
  const input = sentence.match(ADDRESS)?.[0].toLowerCase()
  const query = new Map<string, string>() // stem -> the word as typed
  for (const w of words(sentence)) if (!STOP.has(w) && !query.has(stem(w))) query.set(stem(w), w)
  if (input) query.set(stem('address'), input)
  if (!query.size) return []
  const asked = plain(sentence)
  const coins = coinsIn(sentence)

  const out: ShelfMatch[] = []
  for (const e of index) {
    let sum = 0
    const terms: string[] = []
    for (const [s, w] of query) {
      // A hyphenated word that is not a term itself may match by its parts: top-heavy -> top.
      const weight = e.terms.get(s) ?? Math.max(0, ...(w.includes('-') ? w.split('-').map((p) => e.terms.get(stem(p)) ?? 0) : []))
      if (!weight) continue
      sum += weight
      terms.push(w === input ? 'address' : w)
    }
    const named = e.name.length > 1 && e.name.every((s) => query.has(s)) ? 0.25 : 0
    let score = asked === e.ask ? 1 : Math.min(1, sum / Math.max(2, query.size) + named)
    // A tool that reads other coins than the sentence names can be close, never the answer.
    const reads = e.tool.coins
    if (reads && coins.some((c) => !reads.includes(c))) score = Math.min(score, MATCH_OPEN - 0.05)
    if (score > 0) out.push({ slug: e.tool.slug, score: Math.round(score * 100) / 100, terms, ...(input ? { input } : {}) })
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit)
}
