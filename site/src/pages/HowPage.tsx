import { EX_HOW } from '../explore/copy.ts'
import { PageHead, type BandOrder } from '../explore/PageHead.tsx'
import BuildTrace from '../sections/BuildTrace.tsx'
import DataKit from '../sections/DataKit.tsx'
import Faq from '../sections/Faq.tsx'
import OpenSource from '../sections/OpenSource.tsx'

// /how: one tool followed from its sentence to running code, the data it may read, the source, then the questions.
// The band lights the tool the trace opens on, with the other two traced tools beside it.
const ORDER: BandOrder = {
  desk: ['launch-flow', 'chain-pulse', 'eth-depth', 'launch-check', 'swap-cost',
    'creator-fees', 'eth-price', 'launch-race', 'eth-flow', 'graduation-watch'],
  tab: ['launch-flow', 'chain-pulse', 'eth-depth', 'swap-cost', 'eth-price', 'launch-race', 'creator-fees'],
  phone: ['chain-pulse', 'eth-depth', 'launch-flow', 'eth-price', 'launch-race', 'creator-fees'],
}

export default function HowPage() {
  return (
    <main>
      <PageHead copy={EX_HOW} order={ORDER} />
      <BuildTrace />
      <DataKit />
      <OpenSource />
      <Faq />
    </main>
  )
}
