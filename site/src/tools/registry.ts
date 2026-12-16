import type { ToolDef, ToolMeta } from '../contracts.ts'
import { builtTool } from './built.ts'
import bigPrints from './seed/big-prints.ts'
import chainPulse from './seed/chain-pulse.ts'
import creatorFees from './seed/creator-fees.ts'
import ethDepth from './seed/eth-depth.ts'
import ethFlow from './seed/eth-flow.ts'
import ethPrice from './seed/eth-price.ts'
import graduationWatch from './seed/graduation-watch.ts'
import launchCheck from './seed/launch-check.ts'
import launchFlow from './seed/launch-flow.ts'
import launchRace from './seed/launch-race.ts'
import swapCost from './seed/swap-cost.ts'
import topHolders from './seed/top-holders.ts'

// The shelf: the 12 seed tools in shelf order (the launches first, then ETH on the chain), one file each in
// src/tools/seed/<slug>.ts. Every one reads Robinhood Chain.
export const TOOLS: readonly ToolDef[] = [
  launchRace,
  graduationWatch,
  launchCheck,
  topHolders,
  launchFlow,
  chainPulse,
  creatorFees,
  ethPrice,
  bigPrints,
  ethFlow,
  ethDepth,
  swapCost,
]

// Metadata only, same order (plates, rows, search).
export const SHELF: readonly ToolMeta[] = TOOLS

// A shelf tool, or a built one this page has loaded (built.ts).
export function getTool(slug: string): ToolDef | undefined {
  return TOOLS.find((t) => t.slug === slug) ?? builtTool(slug)
}
