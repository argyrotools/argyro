# Security policy

## Reporting a vulnerability

Please report it privately through
[private vulnerability reporting](https://github.com/argyrotools/argyro/security/advisories/new) (the repository's
Security tab, then "Report a vulnerability"). A public issue would expose the problem before it is fixed.

Tell us what you found, how to reproduce it and what it affects. We aim to confirm a report within 3 days, keep you
updated while we work on it, and publish an advisory once the fix is live. We credit reporters in the advisory unless
they ask us not to.

## Supported versions

Only the latest `main`, which is what https://argyro.io runs.

## Scope

In scope: the code in this repository (the site, the tool sandbox, the build server and the indexer) and the services
built from it at argyro.io, build.argyro.io and data.argyro.io.

Out of scope: Robinhood Chain itself, third-party RPCs and IPFS gateways, Cloudflare, and attacks that need a
compromised device or social engineering. Please do not load-test the live services.

## How built tools are contained

Tools are code written by a model, so they never run with any privilege:

- The site runs every built tool in a worker inside an opaque-origin iframe, served from a site of its own. The worker
  has no network, no DOM and no wallet. It reaches data only through the page's kit (declared calls only), and
  everything it sends back is copied field by field and capped (`site/src/tools/sandbox.ts`,
  `site/public/sandbox.html`). The site's own Content Security Policy limits `connect-src` to the data kit
  (`site/public/_headers`).
- The build server tests new code in a child Node process with nothing in its environment but `PATH`, under Node's
  permission model: reads of the site's source and the test folder only, no writes, no child processes, no workers, no
  code from strings, no built-in modules, and network only to the data kit's hosts (`builder/build.mjs`,
  `builder/run.mjs`). `builder/guard-check.mjs` tries each known escape
  against both the lint and the live run, and CI runs it on every push.
- In production the build server needs a Turnstile pass per build and stops at a daily dollar budget; browsers may
  call it only from the site's own origins (`builder/server.mjs`).
