// Site-wide switches and policy. The release build sets them from the environment (scripts/release.mjs).

const env: Record<string, string | undefined> = import.meta.env ?? {}
const token = env.VITE_TOKEN_ADDRESS?.trim().toLowerCase() ?? ''

export const SITE = {
  name: 'Argyro',
  ticker: '$ARGYRO',
  // null until the account or repo exists (VITE_REPO_URL, VITE_X_URL at release). Anything that links to them hides
  // while null (no dead links, no "soon" link).
  repoUrl: env.VITE_REPO_URL || null,
  xUrl: env.VITE_X_URL || null,
  // The token's address on Robinhood Chain, set at launch (VITE_TOKEN_ADDRESS). The Token section renders only when set.
  tokenAddress: /^0x[0-9a-f]{40}$/.test(token) ? (token as `0x${string}`) : null,
  // Builds from any sentence: on in dev (the local build server) and in a build made with VITE_BUILDS_OPEN=1. While
  // off, the builder matches the shelf and says plainly that new builds are not open yet; it never pretends to build.
  buildsOpen: !!import.meta.env?.DEV || import.meta.env?.VITE_BUILDS_OPEN === '1',
} as const

// Mirror of the breakpoints in tokens.css (min-width, px). Base layout is 390.
export const BREAKPOINTS = { tablet: 768, laptop: 1280, desktop: 1440, wide: 1920 } as const
export const mq = (min: number) => `(min-width: ${min}px)`

// The featured tool: the opening types its sentence, and its plate is the newest one switching on.
export const FEATURED_SLUG = 'launch-race'

// ---------- Symbols the page never shows ----------
// A blocklist of symbols, kept as configuration: the release build passes their FNV-1a hashes (upper case) in
// VITE_HIDDEN_HASHES, comma-separated, and the indexer marks the same launches hidden (indexer/index.mjs). This is the
// page's own check on every list it shows. With no list set, nothing is hidden.
const HIDDEN_SYMBOL_HASHES = new Set(
  (env.VITE_HIDDEN_HASHES ?? '').split(',').map((h) => h.trim()).filter((h) => /^[0-9a-f]{8}$/.test(h)),
)

export function fnv1a(s: string): string {
  let h = 0x811c9dc5
  for (const b of new TextEncoder().encode(s)) {
    h ^= b
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(16).padStart(8, '0')
}

// True for a symbol that must not be shown (compared upper-case).
export const isHiddenSymbol = (symbol: string) => HIDDEN_SYMBOL_HASHES.has(fnv1a(symbol.trim().toUpperCase()))

// One check for every public list.
export const isShowable = (card: { symbol?: string }) => !(card.symbol && isHiddenSymbol(card.symbol))
