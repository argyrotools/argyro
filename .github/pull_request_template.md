## What this changes

## How you checked it

- [ ] `npm run build` and `node scripts/check-shelf.mjs` in `site/`
- [ ] `node indexer/index.mjs --selftest`
- [ ] `node builder/guard-check.mjs`
- [ ] `node builder/make-prompt.mjs` leaves `prompt/system.md` unchanged, or the new one is committed
