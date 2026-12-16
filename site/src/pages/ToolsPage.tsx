import { EX_TOOLS } from '../explore/copy.ts'
import { PageHead, type BandOrder } from '../explore/PageHead.tsx'
import FeedPreview from '../tools/FeedPreview.tsx'
import Shelf from '../tools/Shelf.tsx'

// /tools: the shelf (every tool, live), then what the tools are catching. The band lights the featured tool.
const ORDER: BandOrder = {
  desk: ['launch-flow', 'eth-depth', 'chain-pulse', 'top-holders', 'eth-flow',
    'creator-fees', 'graduation-watch', 'launch-race', 'big-prints', 'eth-price'],
  tab: ['launch-flow', 'eth-depth', 'chain-pulse', 'top-holders', 'creator-fees', 'launch-race', 'graduation-watch'],
  phone: ['eth-price', 'chain-pulse', 'eth-depth', 'creator-fees', 'launch-race', 'graduation-watch'],
}

export default function ToolsPage() {
  return (
    <main>
      <PageHead copy={EX_TOOLS} order={ORDER} />
      <Shelf />
      <FeedPreview />
    </main>
  )
}
