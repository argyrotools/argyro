// The interfaces between the site's three areas (hero, tools, sections). Types only, plus the agreed match thresholds.
// Change a type only together with every place that uses it.
//
// Who implements what (final signatures, stubbed until filled):
//   tools    src/tools/registry.ts   SHELF, getTool()
//            src/tools/runtime.ts    useTool(), useRunLog(), toolSource()
//            src/tools/shelf.ts      searchShelf()
//            src/tools/feed.ts       useFeed()
//            src/tools/Readout.tsx   <Readout>    (the readout graphic, drawn on plates, rows, cards and pages)
//            src/tools/ToolView.tsx  <ToolView>   (a running tool, compact or full)
//            src/data/health.ts      useSourceHealth()
//   hero     src/hero/BuilderInput.tsx <BuilderInput> (also placed in the footer by sections)

import type { ComponentType } from 'react'
import type { rpc } from './data/robinhood.ts'
import type { launchpad } from './data/launchpad.ts'

// ---------- Tool format v0 ----------

// The only data a tool can reach, all of it Robinhood Chain. 'robinhood' is the chain's public RPC. 'launches' is the
// launches on Robinhood Chain, indexed from the chain. 'pools' is ETH's own
// pools on Robinhood Chain (ETH against USDG): price, swaps, depth and gas, indexed from the chain by the same indexer.
export type SourceId = 'robinhood' | 'launches' | 'pools'

// How a tool draws on a plate, a shelf row and its page. Matches the header's readouts.
export type ReadoutKind = 'line' | 'step' | 'ring' | 'bars' | 'stack' | 'band' | 'table'

// Money direction. Drives green/red on numbers (never on plate strokes).
export type Dir = 'up' | 'down' | 'flat'

// One declared data call. Shown on the tool page ("Data calls") and in the build trace. Declared, not inferred:
// the runtime checks that a tool only calls what it declares.
export interface DataCall {
  source: SourceId
  call: string // 'GET /api/tokens?sort=new', 'GET /api/eth', 'eth_blockNumber'
  everyMs?: number // how often it repeats; omitted = once
}

// The metadata of a tool. Everything the shelf, search, plates and pages need without running it.
export interface ToolMeta {
  slug: string // url id, kebab-case, stable forever: /t/<slug>
  name: string // sentence case, <= 22 chars: 'Creator fees'
  ask: string // the sentence it answers, <= 72 chars, ends with ? or .
  summary: string // what you get, one line, <= 96 chars
  sources: SourceId[]
  calls: DataCall[]
  readout: ReadoutKind
  cadenceMs: number // how often the reading updates; 0 = on every message
  keywords: string[] // lower-case search terms, 8-16
  // The coins the tool reads: ['ETH']; [] = none (one launch token); omitted = any coin. A sentence that names a coin
  // outside this list never opens the tool (search keeps it among the closest).
  coins?: string[]
  needs?: 'token' // the tool works on one token address (launch-check, top-holders)
  version: string // semver of the tool file: '0.1.0'
  author: 'house' | `0x${string}` // 'house' = written by the Argyro team
  parent?: string // slug of the tool this file was really derived from (remix lineage)
  file: string // repo path: 'src/tools/seed/creator-fees.ts'
}

// One reading: what a tool says right now. Every field the UI shows is real data with its time.
export interface Reading {
  at: number // ms epoch of the data behind this reading (shown in UTC)
  value: string // the headline reading, formatted: '$1,394.21', '+$12.4k', '72%'
  dir?: Dir
  label: string // what value is, <= 28 chars: 'ETH on Robinhood Chain'
  unit?: string // where the number alone misleads, a short unit a phone plate shows under it: 'a swap'
  answer: string // the plain-sentence answer, <= 96 chars: 'ETH is $1,394.21 on Robinhood Chain, up 2.1% in 24 h.'
  subject?: { symbol: string; logo?: string; address?: string } // the coin or token the reading is about
  stats?: { label: string; value: string; dir?: Dir }[] // 2-4 secondary readings; stats[0] also shows on the plate
  series?: { t: number; v: number }[] // line, step: oldest first
  zero?: boolean // draw a zero line (net flow, changes)
  ring?: { value: number; max: number; second?: { value: number; max: number } }
  bars?: { label: string; value: number; display: string; logo?: string; dir?: Dir; href?: string }[]
  stack?: { label: string; pct: number }[] // a 100% stacked bar, pct sums to 100
  band?: { left: number; right: number; leftLabel: string; rightLabel: string } // two sides of one whole
  columns?: string[] // table head
  rows?: { cells: string[]; dir?: Dir; href?: string; dim?: boolean }[]
}

// standby: no first reading yet (never show 0 or a dash; show the plate dimmed). stale: no update for 3x cadence
// (min 15 s), last reading kept and marked. error: the source failed; retrying.
export type ToolStatus = 'standby' | 'live' | 'stale' | 'error'

export interface ToolState {
  slug: string
  status: ToolStatus
  reading?: Reading
  error?: string
  input?: string // the token address a 'needs: token' tool is running on
  startedAt: number // when this page started the run (ms)
  ticks: number // readings since startedAt
}

// Something a tool caught. The feed shows these, newest first.
export type EventKind = 'print' | 'launch' | 'graduation' | 'flip' | 'flow' | 'extreme'
export interface ToolEvent {
  id: string // stable for de-duplication: tx hash, 'graduated:<address>'
  slug: string
  kind: EventKind
  at: number // ms epoch of the event itself (backfilled events keep their real time)
  text: string // one plain sentence, <= 90 chars: '$1.9k ETH buy at 1,393.97.'
  value?: string
  dir?: Dir
  subject?: { symbol: string; logo?: string; address?: string }
  href?: string // external proof (explorer tx/address) when there is one
}

// The five steps of a build. Today the trace shows a shelf tool's real run through them; the agent backend reuses
// them for live builds.
export type BuildStage = 'reading' | 'data' | 'writing' | 'testing' | 'live'
export interface RunLogLine {
  at: number
  stage: BuildStage
  text: string
  ms?: number // how long the step took, when it has a duration
}

// The data kit: the only door a tool has to the outside. Tools never call fetch or WebSocket themselves.
export interface DataKit {
  robinhood: { rpc: typeof rpc }
  launches: { get: typeof launchpad }
  pools: { get: typeof launchpad } // the same indexer API as launches, its /api/eth and /api/gas routes
}

export interface ToolContext {
  kit: DataKit
  input?: string // token address for 'needs: token' tools
  signal: AbortSignal // aborted when the run stops; pass it to every request
  emit(event: Omit<ToolEvent, 'slug'>): void // post to the feed
  log(stage: BuildStage, text: string, ms?: number): void // run log for the trace and the tool page
}

// A runnable tool: its metadata plus run(). run() pushes readings with set() and returns its cleanup.
export interface ToolDef extends ToolMeta {
  run(ctx: ToolContext, set: (reading: Reading) => void): () => void
  // For 'needs: token' tools: the token to show when nobody picked one (the launch closest to graduating).
  defaultInput?(kit: DataKit, signal: AbortSignal): Promise<{ address: string; symbol: string }>
  // Optional custom detail under the standard full view.
  Detail?: ComponentType<{ state: ToolState }>
}

// ---------- Shelf search (tools implements, hero calls) ----------

export interface ShelfMatch {
  slug: string
  score: number // 0..1
  terms: string[] // the words of the sentence that matched, for the trace and the result line
  input?: string // a 0x address found in the sentence
}

// score >= MATCH_OPEN opens the tool; MATCH_NEAR..MATCH_OPEN lists it as "closest on the shelf"; below = no match.
export const MATCH_OPEN = 0.5
export const MATCH_NEAR = 0.2

// ---------- The builder (hero implements; sections place the compact one in the footer) ----------

export type BuildPhase =
  | { phase: 'idle' }
  | { phase: 'matched'; sentence: string; match: ShelfMatch } // today: the shelf tool opens live
  | { phase: 'needs-input'; sentence: string; match: ShelfMatch; suggestion?: { address: string; symbol: string } }
  | { phase: 'no-match'; sentence: string; near: ShelfMatch[] } // today: honest "not open yet" + closest tools
  | { phase: 'building'; sentence: string; stage: BuildStage; log: RunLogLine[]; startedAt: number } // backend later
  | { phase: 'live'; sentence: string; slug: string; ms: number } // backend later
  | { phase: 'failed'; sentence: string; reason: string } // backend later
  | { phase: 'limit'; sentence: string; resetsAt: number } // backend later: free builds back at 00:00 UTC

export interface BuilderInputProps {
  variant: 'hero' | 'compact' // compact: footer row; on a match it navigates to /t/<slug>
  onPhase?: (phase: BuildPhase) => void // the hero listens to move and light the matching plate
  chips?: boolean // compact: the starter chips too (the footer shows them beside the input from 1280 px)
}

// ---------- Readout and tool views (tools implements; hero and sections use) ----------

export interface ReadoutProps {
  kind: ReadoutKind
  reading?: Reading // undefined = standby: draw nothing, never zeros
  variant: 'plate' | 'lit' | 'thumb' | 'card' | 'full' // lit = drawn on the switched-on plate in --lit-ink
  width: number // CSS px of the drawing box
  height: number
  depth?: number // 0 near .. 1 far: far plates draw dimmer (tilt-shift falloff), never blurred per frame
}

export interface ToolViewProps {
  slug: string
  input?: string
  variant: 'compact' | 'full' // compact: answer + reading + readout + stats (build trace, token); full: the tool page
  inkHeight?: number // compact: the readout's height, 120 by default (the token page's wide cards ask for more)
}

// ---------- Source health (tools implements in src/data/health.ts; nav and the data kit section read it) ----------

export interface SourceHealth {
  robinhood: { block?: number; blocksPerSec?: number; baseFeeGwei?: number; txInBlock?: number; at?: number }
  launches: { launched24h?: number; swaps24h?: number; graduating?: number; lagSeconds?: number; at?: number }
  pools: {
    eth?: { price: number; change24hPct: number } // the nav chip and the data kit: Robinhood Chain runs on ETH
    depthUsd?: number // USDG it takes to move ETH 1% up, all followed pools together
    swaps1h?: number
    volume1hUsd?: number
    swapUsd?: number // what one ETH swap costs in gas, in USD
    at?: number
  }
}
