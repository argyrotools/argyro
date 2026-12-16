# Data API

Every Argyro tool reads Robinhood Chain through `https://data.argyro.io`, a small read API served by
[`indexer/index.mjs`](../indexer/index.mjs). It is public and needs no key. Every route answers `GET` with JSON and
`access-control-allow-origin: *`, and the edge may serve the same answer for up to 5 seconds.

Times are Unix milliseconds. USD amounts are numbers rounded to the cent. Addresses are lowercase.
`GET /` lists the routes.

| Route | What it returns | Query |
| --- | --- | --- |
| [`/health`](https://data.argyro.io/health) | The indexed block, how far behind the chain it is, and counts | |
| [`/api/stats`](https://data.argyro.io/api/stats) | Launches and graduations in the last 24 h, swaps, the ETH price | |
| [`/api/tokens`](https://data.argyro.io/api/tokens?limit=5) | Launches as cards | `sort`: `new`, `progress`, `graduated`, `trending` or `fees`; `stage`; `limit` 1 to 100 (50); `page` |
| `/api/tokens/<address>` | One launch's card | |
| `/api/tokens/<address>/holders` | Its holders, from its Transfer events | `limit` 1 to 200 (20) |
| `/api/tokens/<address>/trades` | Its latest trades, newest first | `limit` 1 to 200 (20) |
| `/api/wallets/<address>/launches` | The launches one creator made | as `/api/tokens` |
| [`/api/swaps/recent`](https://data.argyro.io/api/swaps/recent?limit=5) | The latest launch trades across all tokens | `limit` 1 to 200 (50); `side`: `buy` or `sell`; `by=creator` |
| [`/api/eth`](https://data.argyro.io/api/eth) | ETH in the chain's own ETH pools: price, its last hour, 1 h and 24 h change, depth, each pool | |
| [`/api/eth/swaps`](https://data.argyro.io/api/eth/swaps?limit=5) | The latest swaps in those pools | `limit` 1 to 200 (50); `minusd` |
| [`/api/eth/flow`](https://data.argyro.io/api/eth/flow?minutes=15) | ETH bought and sold, minute by minute | `minutes` 1 to 240 (15) |
| [`/api/gas`](https://data.argyro.io/api/gas) | The gas price, and what a swap, a launch buy and a transfer cost | |
| `/logo/<address>` | A launch's image | |

Defaults are in parentheses. A bad query answers `400` with `{ "error": "..." }`, an unknown route `404`, and the
API answers `503` for the minute or so it takes to backfill after a restart.

## Examples

The answers below are real, trimmed where they repeat.

```sh
curl -s https://data.argyro.io/health
```

```json
{
  "ok": true,
  "indexer": { "block": 139633326, "behindSeconds": 1 },
  "launches": 1008,
  "trades": 27382,
  "ethPools": 5,
  "ethSwaps": 73524
}
```

`ok` is true while the indexer is less than 60 seconds behind the chain.

```sh
curl -s 'https://data.argyro.io/api/eth/flow?minutes=2'
```

```json
{
  "minutes": [
    { "at": 1797438180000, "buyUsd": 3823.73, "sellUsd": 5555.86, "buys": 25, "sells": 50 },
    { "at": 1797438240000, "buyUsd": 3897.88, "sellUsd": 4430.66, "buys": 39, "sells": 30 },
    { "at": 1797438300000, "buyUsd": 4214.48, "sellUsd": 8669.12, "buys": 19, "sells": 60 }
  ],
  "buyUsd": 11936.09,
  "sellUsd": 18655.64,
  "buys": 83,
  "sells": 140
}
```

`minutes` holds one bin per minute plus the minute in progress, oldest first.

```sh
curl -s https://data.argyro.io/api/eth
```

```json
{
  "at": 1797438340000,
  "price": 1312.96,
  "change1hPct": -0.57,
  "change24hPct": -5.3,
  "history": [[1797434762996, 1320.54], [1797434822999, 1317.34]],
  "swaps1h": 5316,
  "volume1hUsd": 767048.21,
  "depthUpUsd": 46211.38,
  "depthDownUsd": 46677,
  "pools": [
    {
      "id": "0xa791e5169faf703c0b63fd9552c33ec1128a773a00f5dc33a640da62a022cd35",
      "eth": "ETH",
      "fee": 8388608,
      "hooks": "0x987e330f00b79864a07fe81dfac344d0078abcc0",
      "price": 1312.51,
      "lastSwapAt": 1797438340000,
      "swaps1h": 3994,
      "depthUpUsd": 16094.56,
      "depthDownUsd": 16256.72
    }
  ]
}
```

`depthUpUsd` and `depthDownUsd` are the USD it takes to move the price 1% up or down, summed over the pools that
traded in the last 10 minutes.

```sh
curl -s https://data.argyro.io/api/gas
```

```json
{
  "at": 1797438303343,
  "gwei": 0.020504,
  "ethUsd": 1312.96,
  "swap": { "gas": 210169, "eth": 0.000004309305176, "usd": 0.005658 },
  "launchBuy": { "gas": 87503, "eth": 0.000001794161512, "usd": 0.002356 },
  "transfer": { "gas": 21000, "eth": 0.000000430584, "usd": 0.000565 }
}
```

## Running your own

`node indexer/index.mjs` serves the same API on `http://127.0.0.1:5301` from public RPC, with no dependencies and
no keys. It backfills in about a minute, then follows the chain. `node indexer/index.mjs --selftest` checks its
decoders and input checks without touching the network.
