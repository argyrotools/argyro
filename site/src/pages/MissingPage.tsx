import { EX_MISSING, type PageCopy } from '../explore/copy.ts'
import { PageHead, type BandOrder } from '../explore/PageHead.tsx'

// A page that does not exist (and /t/ with no such tool): the explore head over a band of live plates.
const ORDER: BandOrder = {
  desk: ['launch-flow', 'chain-pulse', 'eth-depth', 'top-holders', 'eth-flow',
    'launch-race', 'eth-price', 'swap-cost', 'big-prints', 'graduation-watch'],
  tab: ['launch-flow', 'chain-pulse', 'eth-depth', 'top-holders', 'launch-race', 'swap-cost', 'big-prints'],
  phone: ['launch-race', 'chain-pulse', 'eth-depth', 'eth-price', 'swap-cost', 'big-prints'],
}

export default function MissingPage({ copy = EX_MISSING }: { copy?: PageCopy }) {
  return (
    <main>
      <PageHead copy={copy} order={ORDER} />
    </main>
  )
}
