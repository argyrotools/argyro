# Argyro site

The web front of Argyro. Vite, React and TypeScript, plain CSS with custom properties.

## Run

```sh
npm install
npm run dev         # dev server, http://localhost:5173
npm run typecheck
npm run build       # typecheck, then a production build in dist/
npm run preview     # serve dist/
```

`PORT` sets the dev or preview port and `VITE_CACHE_DIR` moves Vite's dependency cache, so two dev servers can run
side by side:

```sh
PORT=5180 VITE_CACHE_DIR=node_modules/.vite-5180 npm run dev
```

Needs Node 20.19 or later. The files in `src/data/` are plain TypeScript and also run in Node 23.6 or later.

In dev the site reads the indexer on http://127.0.0.1:5301 (`node indexer/index.mjs` from the repo root).
`VITE_LAUNCH_API=https://data.argyro.io npm run dev` reads the live one instead.

## Layout

| Path | What it is |
| --- | --- |
| `index.html` | Entry. Paints the ground colour before any script runs. |
| `public/brand/` | Logo (1024 px WebP), X header (1920 px WebP), `mark.svg`, `favicon.svg` |
| `public/fonts/`, `public/logos/` | Self-hosted fonts (SIL OFL) and coin and source logos |
| `public/_headers` | Production headers; the CSP's `connect-src` is the data kit |
| `src/main.tsx` | Root: error boundary, router |
| `src/App.tsx` | Routes |
| `src/home/` | The home: one screen, four chapters, the agent cursors, the live strip |
| `src/explore/` | The explore pages' head and check section, and their copy |
| `src/pages/` | One file per route |
| `src/hero/` | The plate field, the plate, the builder input, the opening |
| `src/tools/` | Tool registry and runtime, the 12 seed tools, readouts, shelf and feed |
| `src/sections/` | Nav, footer, and the sections of `/how` and `/token` |
| `src/content/copy.ts` | The static copy (the explore pages' in `src/explore/copy.ts`) |
| `src/styles/`, `src/ui/` | Tokens, fonts and base styles; format helpers, icons, logos |
| `src/scroll.ts` | The one Lenis smooth-scroll instance (it honours reduced motion by itself) |
| `src/data/` | Data layer, below |
| `scripts/` | `check-shelf.mjs` (search checks) and `release.mjs` (the production build) |

## Data

Every source is public and keyless, and all of it is Robinhood Chain. Base URLs live in `src/data/sources.ts`.

- `robinhood.ts`: `rpc(method, params, ttlMs)` calls the chain's public JSON-RPC, batched, with backoff on a 429.
- `launchpad.ts`: `launchpad(path, ttlMs)` reads one route of our indexer's API (`indexer/index.mjs`): launches, token
  cards, trades, holders, stats and health, and ETH's own pools on the chain (`/api/eth`, `/api/eth/swaps`,
  `/api/eth/flow`, `/api/gas`).
- `health.ts`: the live health of the three sources, for the nav's ETH chip and the data kit section.
- `cache.ts`: the short-lived cache the clients share.

From live checks:

- The indexer's `/health` answers `ok: false` while it trails the chain. Show how old the data is rather
  than assuming it is live.

## Rules for code here

- Put braces around every `useEffect` body that calls a browser API. Current Chrome returns a Promise from
  `window.scrollTo`, and an expression-bodied effect hands it to React as the cleanup, which blanks the app.
- Keep the root error boundary.
- Move and fade with `transform` and `opacity` only; never animate layout properties.
- Fonts are self-hosted and SIL OFL. No secrets, keys or personal paths in this folder.
