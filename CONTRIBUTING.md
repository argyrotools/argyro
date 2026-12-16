# Contributing to Argyro

Issues and pull requests are welcome. For anything larger than a fix, open an issue first so we can agree on the
change before you spend time on it. Please report security problems privately, as [SECURITY.md](SECURITY.md)
describes; a public issue would expose them before a fix.

## Setup

Node 25 or later, then follow "Run it locally" in the [README](README.md). Building tools locally also needs the
`claude` CLI, signed in; everything else runs without it.

## Before you open a pull request

Run the same checks as CI:

```sh
cd site && npm run build && node scripts/check-shelf.mjs && cd ..
node indexer/index.mjs --selftest
node builder/guard-check.mjs
node builder/make-prompt.mjs && git diff --exit-code builder/prompt/system.md
```

If the last one shows a diff, your change touched something the build prompt is generated from (the data kit, its
helpers or the example tools). Commit the regenerated `system.md` with it.

## What gets merged

- Data stays public, keyless and on Robinhood Chain. A source or tool that needs a key, a wallet or another chain
  will not be merged.
- Built tools stay inside the data kit. A change that widens the sandbox needs a security review first.
- Movement and fades use `transform` and `opacity` only; layout properties are never animated. Fonts stay
  self-hosted under the SIL OFL.
- No secrets, personal paths or tracking scripts.
- Code, comments and docs are in English.

## Code of conduct

Everyone taking part follows the [code of conduct](CODE_OF_CONDUCT.md).
