<p align="center">
  <img src="site/public/brand/header-1920.webp" alt="Argyro. Ask for a tool. It stays live." width="100%">
</p>

# Argyro

[![ci](https://github.com/argyrotools/argyro/actions/workflows/ci.yml/badge.svg)](https://github.com/argyrotools/argyro/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Argyro builds small live tools for Robinhood Chain from one sentence. You write what you want to watch, and a model
writes one TypeScript file against a fixed data kit. A type check, a lint and a live run test the file before anyone
sees it. Then the tool runs in your browser and keeps its numbers current. It is free, with no wallet and no sign-up.

Site: https://argyro.io. X: [@ArgyroTools](https://x.com/ArgyroTools).

## What is live

Every link below is public and needs no key.

| What | Where |
| --- | --- |
| A tool built from one sentence in 31 seconds, on the first try: ETH bought and sold each minute in the chain's ETH pools, refreshed every 15 seconds | [the tool](https://argyro.io/t/eth-minute-volume), [its record and source](https://build.argyro.io/api/tools/eth-minute-volume) |
| Every tool on the shelf | [argyro.io/tools](https://argyro.io/tools) |
| The indexer the tools read, [`indexer/index.mjs`](indexer/index.mjs) | [health](https://data.argyro.io/health), [ETH on chain](https://data.argyro.io/api/eth), [daily stats](https://data.argyro.io/api/stats) |
| The build server, [`builder/server.mjs`](builder/server.mjs) | [health](https://build.argyro.io/api/health), [built tools](https://build.argyro.io/api/tools) |

Each tool's page also shows its source code.

## How a build works

1. The sentence is matched against the shelf first. If a tool already answers it, that tool opens instead.
2. Otherwise the model gets [`prompt/system.md`](builder/prompt/system.md): the rules, the data kit's types and
   four example tools, generated from the site's own source by [`make-prompt.mjs`](builder/make-prompt.mjs). It
   writes one TypeScript file, or refuses when the kit cannot answer the question.
3. The file has to pass the site's strict type check and a lint that keeps it inside the data kit
   ([`check.mjs`](builder/check.mjs)).
4. Then it runs for real in a child Node process with nothing in its environment but `PATH`, under Node's permission
   model, and [`run.mjs`](builder/run.mjs) lets it reach only the kit's hosts and load no built-in module. Its first
   value has to arrive in time, and every number it shows has to be a real number (no NaN, Infinity or undefined).
5. A failure goes back to the model with the reason, at most twice. A tool that passes is saved and opens live.

## Safety

Tools are code written by a model, so they run with no privilege at all.

- On the site, a built tool runs in a worker inside an opaque-origin iframe served from a separate site. The worker
  has no network, no DOM and no wallet, and it reads data only through the page's kit
  ([`sandbox.ts`](site/src/tools/sandbox.ts), [`sandbox.html`](site/public/sandbox.html)).
- On the build server, new code is tested with no keys in its environment, no file writes, no child processes, no
  built-in modules and no code from strings ([`build.mjs`](builder/build.mjs), [`run.mjs`](builder/run.mjs)).
  [`guard-check.mjs`](builder/guard-check.mjs) tries each known escape against the lint and the live run, and fails
  if one gets through.
- In production every build needs a Turnstile pass and a daily budget caps the spend. Browsers may call the build
  server only from the site's own origins.

To report a vulnerability, see [SECURITY.md](SECURITY.md).

## Run it locally

You need Node 25 or later, for the network permission the live test uses. Building tools also needs the `claude` CLI,
signed in.

```sh
cd site && npm ci && cd ..

# then, each in its own terminal:
node indexer/index.mjs     # the read API on http://127.0.0.1:5301 (backfills in about a minute)
node builder/server.mjs    # the build server on http://127.0.0.1:5300
cd site && npm run dev     # the site on http://localhost:5173
```

To work on the site alone, skip the indexer and read the live data: `VITE_LAUNCH_API=https://data.argyro.io npm run dev`
in `site/`.

`node builder/server.mjs --public` is the production mode. It bills `ANTHROPIC_API_KEY`, checks Turnstile on every
build, answers cross-origin requests only from the site's own origins and stops at a daily budget. The settings it
needs are listed at the top of [`server.mjs`](builder/server.mjs).

## Checks

CI runs these on every push to `main` and on every pull request:

```sh
cd site && npm run build && node scripts/check-shelf.mjs && cd ..   # strict type check, production build, shelf search
node indexer/index.mjs --selftest                                    # decoders and input checks
node builder/guard-check.mjs                                         # sandbox escapes are caught (no model calls)
node builder/make-prompt.mjs && git diff --exit-code builder/prompt/system.md   # the prompt matches the source
```

## Layout

| Path | What it is |
| --- | --- |
| [`site/`](site) | The web app (Vite, React, TypeScript): the shelf, the tool pages, the build input and the sandbox that runs built tools. [Its README](site/README.md) covers the layout and the data layer. |
| [`builder/`](builder) | The build server: the prompt, the model call, the checks, the live test and the HTTP API the site calls. |
| [`indexer/`](indexer) | The chain indexer: launches, trades, holders and ETH's own pools on Robinhood Chain, served as a small read API. One file, no dependencies. |

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first; everyone taking part follows the
[code of conduct](CODE_OF_CONDUCT.md).

## License

MIT, see [LICENSE](LICENSE). The fonts in [`site/public/fonts/`](site/public/fonts) are Commit Mono by Eigil Nikolajsen
and TASA Orbiter by the TASA Typeface Collection authors, both under the SIL Open Font License 1.1, with their licences
next to the files. The ETH and Robinhood Chain logos in [`site/public/logos/`](site/public/logos) belong to their
owners and only name the data sources. npm dependencies keep their own licences.
