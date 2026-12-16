// Every external base URL the site reads, in one place. All are public, keyless and answer any origin (CORS *).

// Robinhood Chain: the chain's official public JSON-RPC (rate-limited per visitor; quick bursts get a 429).
export const RH_RPC = 'https://rpc.mainnet.chain.robinhood.com'
export const RH_CHAIN_ID = 4663

// The launch API: launches on Robinhood Chain, indexed from the chain by our own indexer (indexer/index.mjs). Token
// cards, holders, trades, recent swaps, creators' launches, stats and health; and ETH's own pools on the chain (ETH
// against USDG): price, big swaps, buy and sell flow, depth and gas.
// Paths start with /api/ or /health. Production sets VITE_LAUNCH_API at build time; dev reads the local indexer.
export const LAUNCH_API: string = import.meta.env?.VITE_LAUNCH_API ?? 'http://127.0.0.1:5301'
