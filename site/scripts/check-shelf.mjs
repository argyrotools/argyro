// Self-check for the shelf search (src/tools/shelf.ts): the hero's starter chips open their tools, the acceptance
// sentences land on the tools they ask for, and an unrelated sentence matches nothing. Run: node scripts/check-shelf.mjs
import assert from 'node:assert/strict'
import { HERO, HOME } from '../src/content/copy.ts'
import { MATCH_OPEN } from '../src/contracts.ts'
import { SHELF } from '../src/tools/registry.ts'
import { searchShelf } from '../src/tools/shelf.ts'

const top = (s) => searchShelf(s)[0]
for (const chip of HERO.chips) {
  const m = top(chip.sentence)
  assert.equal(m?.slug, chip.slug, `chip "${chip.label}" opened ${m?.slug}`)
  assert.ok(m.score >= MATCH_OPEN, `chip "${chip.label}" scored ${m.score}`)
}
// The question the home's agent types must open the plate that lands lit.
assert.equal(top(HOME.demo)?.slug, 'launch-race', `home demo opened ${top(HOME.demo)?.slug}`)
assert.ok(top(HOME.demo).score >= MATCH_OPEN, `home demo scored ${top(HOME.demo).score}`)
assert.deepEqual(searchShelf('Write me a poem about cats'), [])
for (const t of SHELF) assert.equal(searchShelf(t.ask, 12).find((m) => m.slug === t.slug)?.score, 1, `${t.slug} own ask`)
const addr = '0x1de6dc5e51967671bbc85244a5ce29aef141b7d9'
assert.deepEqual([top(addr).slug, top(addr).input], ['launch-check', addr])
assert.equal(top('top holders of ' + addr).slug, 'top-holders')
assert.equal(top('show me whale swaps on eth').slug, 'big-prints')
assert.equal(top('how busy is the chain').slug, 'chain-pulse')
assert.equal(top('how deep is eth liquidity').slug, 'eth-depth')
assert.equal(top('what does gas cost for a swap').slug, 'swap-cost')
assert.equal(top('which creators earned the most fees').slug, 'creator-fees')
assert.equal(top('eth price now').slug, 'eth-price')
assert.equal(top('is anyone buying eth').slug, 'eth-flow')
// A coin the tools do not read never opens one: honest no-match, the ETH tool stays among the closest.
const opens = (s) => searchShelf(s).filter((m) => m.score >= MATCH_OPEN).map((m) => m.slug)
assert.deepEqual(opens('btc price now'), [])
assert.deepEqual(opens('who is buying sol right now'), [])
assert.ok(searchShelf('btc price now').some((m) => m.slug === 'eth-price'), 'eth-price stays closest')
assert.equal(top('which launches are near graduation').slug, 'graduation-watch')
assert.equal(top('who holds the most of ' + addr).slug, 'top-holders')
assert.equal(top('which launches graduated today').slug, 'graduation-watch')
assert.ok(top('which launches graduated today').score >= MATCH_OPEN)
console.log('shelf search ok:', HERO.chips.map((c) => `${c.slug} ${top(c.sentence).score}`).join(', '))
