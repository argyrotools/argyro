<p align="center">
  <img src="docs/assets/cover.jpg" alt="Argyro. Ask for a tool. It stays live. Small live tools for Robinhood Chain, built from one sentence." width="100%">
</p>

<p align="center">
  <a href="https://argyro.io"><img src="https://img.shields.io/badge/Open-argyro.io-E52BF5?style=for-the-badge" alt="Open argyro.io"></a>
  <a href="https://x.com/ArgyroTools"><img src="https://img.shields.io/badge/Follow-%40ArgyroTools-111111?style=for-the-badge&logo=x&logoColor=white" alt="Follow @ArgyroTools on X"></a>
</p>

<p align="center">
  <a href="https://github.com/argyrotools/argyro/actions/workflows/ci.yml"><img src="https://github.com/argyrotools/argyro/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-8A0A9E" alt="MIT licence"></a>
  <a href="https://data.argyro.io/health"><img src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fdata.argyro.io%2Fhealth&query=%24.launches&label=launches%20indexed&color=8A0A9E" alt="Launches indexed, read live from data.argyro.io"></a>
  <a href="https://data.argyro.io/health"><img src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fdata.argyro.io%2Fhealth&query=%24.indexer.behindSeconds&label=indexer&suffix=%20s%20behind%20the%20chain&color=8A0A9E" alt="How far the indexer is behind the chain, read live"></a>
  <img src="https://img.shields.io/badge/node-25%2B-3C873A?logo=nodedotjs&logoColor=white" alt="Node 25 or later">
  <img src="https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white" alt="TypeScript, strict">
</p>

Argyro turns one sentence into a small live tool for Robinhood Chain. Ask what you want to watch. In about 30
seconds a model writes the tool, a type check and a sandboxed live run test it, and it opens on its own page with
real numbers that keep updating. It is free and runs in your browser, with no wallet to connect. A wallet holding
1,000,000 $ARGYRO can sign one message, never a transaction, for 50 builds a day on a bigger model instead of 10.

<p align="center">
  <img src="docs/assets/film.webp" alt="A question typed into Argyro, its real run log, and the live tool it became" width="100%">
</p>
<p align="center"><sub>One real build: the question, its run log as it printed, and the tool reading the chain. The tools on screen replay five recorded minutes of chain data, sped up.</sub></p>

## What you get

- Twelve tools are already on the shelf: launches, holders, creator fees, ETH's price, depth and flow, big swaps,
  gas and the chain's own pulse, each refreshing every 2 to 30 seconds. Ask a question one of them answers and it
  opens at once.
- Tools read only the data kit: Robinhood Chain over public RPC and Argyro's own indexer. A build fails if its first
  value is late, if any number it shows is NaN, Infinity or undefined, or if it calls anything outside the kit.
- Every tool page shows the tool's source and its run log, with each data call, how fast it answered and each check
  it passed.
- New code is tested on the server with no keys, no file writes and no network beyond the kit. In your browser it
  runs in a worker inside an opaque-origin frame, with no DOM and no wallet.
- The indexer behind every tool is a public API at [data.argyro.io](https://data.argyro.io), described in
  [docs/data-api.md](docs/data-api.md).

## Live right now

Every link opens a running tool. Nothing needs a key or a wallet.

### Built from one sentence

| Tool | The sentence | Updates | Record |
| --- | --- | --- | --- |
| [ETH per minute](https://argyro.io/t/eth-minute-volume) | How much ETH changes hands on Robinhood Chain each minute? | 15 s | [source and log](https://build.argyro.io/api/tools/eth-minute-volume) |
| [Multi-launch creators](https://argyro.io/t/multi-launch-creators) | Which creators launched more than one token in the last 24 hours? | 15 s | [source and log](https://build.argyro.io/api/tools/multi-launch-creators) |

### On the shelf

All twelve are at [argyro.io/tools](https://argyro.io/tools), and their source is in
[`site/src/tools/seed/`](site/src/tools/seed).

| Tool | What it shows | Updates |
| --- | --- | --- |
| [Launch race](https://argyro.io/t/launch-race) | The last hour's launches ranked by unique buyers, with farm creators flagged | 15 s |
| [Graduation watch](https://argyro.io/t/graduation-watch) | Tokens nearest graduation, their pace, and when they get there at that pace | 10 s |
| [Launch check](https://argyro.io/t/launch-check) | A score from buyers, holder spread and the creator's record, with every check shown | 15 s |
| [Top holders](https://argyro.io/t/top-holders) | Who holds the supply: the top 10, the creator, the pool and everyone else | 30 s |
| [Launch flow](https://argyro.io/t/launch-flow) | Net buys minus sells across launches, minute by minute, for the last 30 minutes | 5 s |
| [Robinhood Chain pulse](https://argyro.io/t/chain-pulse) | Blocks a second, gas price and transactions, straight from the chain | 2 s |
| [Creator fees](https://argyro.io/t/creator-fees) | The launches whose creators earned the most in trading fees over 24 h, with each fee rate | 30 s |
| [ETH price on chain](https://argyro.io/t/eth-price) | ETH's price in the chain's own ETH/USDG pools, the last hour drawn, with its 1 h and 24 h change | 5 s |
| [Big prints](https://argyro.io/t/big-prints) | ETH swaps of $1k or more in the chain's ETH pools, with side, size, price and the transaction | 5 s |
| [ETH flow](https://argyro.io/t/eth-flow) | ETH bought against ETH sold over the last hour, minute by minute | 10 s |
| [ETH depth](https://argyro.io/t/eth-depth) | The USDG it takes to push ETH 1% up or down, pool by pool | 5 s |
| [Swap cost](https://argyro.io/t/swap-cost) | Gas for an ETH swap, a launch buy and a plain transfer, in USD, from the latest transactions | 30 s |

## Screens

<table>
  <tr>
    <td width="50%"><a href="https://argyro.io"><img src="docs/assets/screen-home.png" alt="The home page: ask for a tool, with live tools around the question"></a></td>
    <td width="50%"><a href="https://argyro.io/tools"><img src="docs/assets/screen-shelf.png" alt="The shelf: twelve tools, already running"></a></td>
  </tr>
  <tr>
    <td align="center"><sub>Ask for a tool</sub></td>
    <td align="center"><sub>The shelf, already running</sub></td>
  </tr>
  <tr>
    <td width="50%"><a href="https://argyro.io/t/eth-minute-volume"><img src="docs/assets/screen-tool.png" alt="A tool built from one sentence: ETH per minute, with its data calls and run log"></a></td>
    <td width="50%"><a href="https://argyro.io/t/launch-race"><img src="docs/assets/screen-launch-race.png" alt="Launch race: the last hour's launches ranked by unique buyers"></a></td>
  </tr>
  <tr>
    <td align="center"><sub>A tool built from one sentence, with its run log</sub></td>
    <td align="center"><sub>Launch race, from the shelf</sub></td>
  </tr>
</table>

## How a build works

```mermaid
flowchart LR
  Q([One sentence]) --> S{On the shelf?}
  S -- yes --> O([That tool opens])
  S -- no --> M[Model writes the tool]
  M --> C[Type check and lint]
  C -- fails --> M
  C --> R[Live run, sandboxed]
  R -- fails --> M
  R -- passes --> L([Saved and live])
```

1. The sentence is matched against the shelf first. If a tool already answers it, that tool opens instead.
2. Otherwise the model gets [`prompt/system.md`](builder/prompt/system.md): the rules, the data kit's types and
   four example tools, generated from the site's own source by [`make-prompt.mjs`](builder/make-prompt.mjs). It
   writes one TypeScript file, or refuses when the kit cannot answer the question.
3. The file has to pass the site's strict type check and a lint that keeps it inside the data kit
   ([`check.mjs`](builder/check.mjs)).
4. Then it runs for real in a child Node process with nothing in its environment but `PATH`, under Node's permission
   model, and [`run.mjs`](builder/run.mjs) lets it reach only the kit's hosts and load no built-in module. Its first
   value has to arrive in time, and every number it shows has to be a real number.
5. A failure goes back to the model with the reason, at most twice. A tool that passes is saved and opens live.

## Safety

Tools are code written by a model, so the data kit is the only thing they can reach.

- On the site, a built tool runs in a worker inside an opaque-origin iframe served from a separate site. The worker
  has no network, no DOM and no wallet, and it reads data only through the page's kit
  ([`sandbox.ts`](site/src/tools/sandbox.ts), [`sandbox.html`](site/public/sandbox.html)).
- On the build server, new code is tested with no keys in its environment, no file writes, no child processes, no
  built-in modules and no code from strings ([`build.mjs`](builder/build.mjs), [`run.mjs`](builder/run.mjs)).
  [`guard-check.mjs`](builder/guard-check.mjs) tries each known escape against the lint and the live run, and fails
  if one gets through.
- In production every build needs a Turnstile pass and a daily budget caps the spend. Browsers may call the build
  server only from the site's own origins.
- The only thing the site ever asks a wallet to sign is the optional holder sign-in: a plain-text message the build
  server writes (EIP-4361, a one-time nonce that expires in 10 minutes), never a transaction. The server recovers the
  signer and reads its $ARGYRO balance again at every build ([`holder.mjs`](builder/holder.mjs)).

To report a vulnerability, see [SECURITY.md](SECURITY.md).

## Run it locally

You need Node 25 or later, for the network permission the live test uses. Building tools also needs the `claude` CLI,
signed in.

```sh
cd site && npm ci && cd ../builder && npm ci && cd ..

# then, each in its own terminal:
node indexer/index.mjs     # the read API on http://127.0.0.1:5301 (backfills in about a minute)
node builder/server.mjs    # the build server on http://127.0.0.1:5300
cd site && npm run dev     # the site on http://localhost:5173
```

To work on the site alone, skip the indexer and read the live data:

```sh
cd site && VITE_LAUNCH_API=https://data.argyro.io npm run dev
```

`node builder/server.mjs --public` is the production mode: builds bill `ANTHROPIC_API_KEY` instead of the CLI's
login, and the Turnstile check, origin list and daily budget described under [Safety](#safety) apply. The settings
it needs are listed at the top of [`server.mjs`](builder/server.mjs).

## Checks

CI runs these on every push to `main` and on every pull request:

```sh
# strict type check, production build and shelf search
cd site && npm run build && node scripts/check-shelf.mjs && cd ..

# the indexer's decoders and input checks
node indexer/index.mjs --selftest

# the holder sign-in: signatures, replays, edited messages, other origins and passes
node builder/holder.mjs

# every known sandbox escape is caught (no model calls)
node builder/guard-check.mjs

# the prompt matches the source it is generated from
node builder/make-prompt.mjs && git diff --exit-code builder/prompt/system.md
```

## Layout

| Path | What it is |
| --- | --- |
| [`site/`](site) | The web app (Vite, React, TypeScript): the shelf, the tool pages, the build input and the sandbox that runs built tools. [Its README](site/README.md) covers the layout and the data layer. |
| [`builder/`](builder) | The build server: the prompt, the model call, the checks, the live test and the HTTP API the site calls. |
| [`indexer/`](indexer) | The chain indexer: launches, trades, holders and ETH's own pools on Robinhood Chain, served as the [data API](docs/data-api.md). One file, no dependencies. |
| [`docs/`](docs) | The data API reference and the images on this page. |

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first; everyone taking part follows the
[code of conduct](CODE_OF_CONDUCT.md). A new shelf tool is one file in [`site/src/tools/seed/`](site/src/tools/seed)
plus a line in [`registry.ts`](site/src/tools/registry.ts).

## License

MIT, see [LICENSE](LICENSE). The fonts in [`site/public/fonts/`](site/public/fonts) are Commit Mono by Eigil Nikolajsen
and TASA Orbiter by the TASA Typeface Collection authors, both under the SIL Open Font License 1.1, with their licences
next to the files. The ETH and Robinhood Chain logos in [`site/public/logos/`](site/public/logos) belong to their
owners and only name the data sources. npm dependencies keep their own licences.
