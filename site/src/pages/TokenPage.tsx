import { SITE } from '../config.ts'
import { TOKEN } from '../content/copy.ts'
import Check from '../explore/Check.tsx'
import { EX_FOLLOW, EX_TOKEN } from '../explore/copy.ts'
import { PageHead, type BandOrder } from '../explore/PageHead.tsx'
import Soon from '../sections/Soon.tsx'
import Token from '../sections/Token.tsx'

// /token: $ARGYRO (the contract and live holders once SITE.tokenAddress is set), the launch tools live (on $ARGYRO
// once it exists), then the soon board. Before launch the legal line sits under the buttons (the Token section
// carries it after).
// The title leads with the token's mark (the approved glass A) beside its ticker; the band shows Robinhood Chain, where the
// token lives, and the launch tools that check any launch.
const ORDER: BandOrder = {
  desk: ['chain-pulse', 'big-prints', 'eth-flow', 'swap-cost', 'eth-depth',
    'launch-check', 'launch-race', 'launch-flow', 'top-holders', 'graduation-watch'],
  tab: ['chain-pulse', 'big-prints', 'swap-cost', 'eth-depth', 'launch-check', 'launch-flow', 'graduation-watch'],
  phone: ['launch-race', 'chain-pulse', 'top-holders', 'launch-check', 'launch-flow', 'graduation-watch'],
}

export default function TokenPage() {
  const follow = SITE.xUrl ? { label: EX_FOLLOW, href: SITE.xUrl, icon: 'x' as const } : undefined
  return (
    <main>
      <PageHead copy={EX_TOKEN} order={ORDER} secondary={follow} note={SITE.tokenAddress ? undefined : TOKEN.legal}
        facts={[]} mark={<span className="ex-mark"><img src="/brand/logo-1024.webp" width={1024} height={1024} alt="" /></span>} />
      <Token />
      <Check />
      <Soon />
    </main>
  )
}
