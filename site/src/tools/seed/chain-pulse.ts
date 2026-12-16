import type { ToolDef } from '../../contracts.ts'
import type { Block } from '../../data/robinhood.ts'
import { fmtNum, fmtPrice } from '../../ui/format.ts'
import { count, poll, sleep } from '../lib.ts'

// How busy Robinhood Chain is, straight from the chain's public RPC: blocks a second (height change over wall-clock time
// between polls), the base fee and the transactions in the latest block. One call a poll: the latest block carries its
// own number, and the 1.9 s cache lets the page's health line share it.

const SPAN_MS = 300_000 // the line shows the last 5 minutes
const AVG_MS = 30_000 // the headline is the last 30 s

const tool: ToolDef = {
  slug: 'chain-pulse',
  name: 'Robinhood Chain pulse',
  ask: 'How busy is Robinhood Chain right now?',
  summary: 'Blocks a second, gas price and transactions, straight from the chain.',
  sources: ['robinhood'],
  calls: [{ source: 'robinhood', call: 'eth_getBlockByNumber latest', everyMs: 2_000 }],
  readout: 'line',
  cadenceMs: 2_000,
  keywords: ['robinhood', 'chain', 'blocks', 'block', 'gas', 'fee', 'busy', 'network', 'tps', 'transactions', 'congestion', 'speed'],
  coins: [],
  version: '0.1.1',
  author: 'house',
  file: 'src/tools/seed/chain-pulse.ts',

  run(ctx, set) {
    const { kit, signal } = ctx
    const polls: { at: number; n: number }[] = []
    const series: { t: number; v: number }[] = []

    const read = async (ttl = 1_900) => {
      const block = await kit.robinhood.rpc<Block>('eth_getBlockByNumber', ['latest', false], ttl)
      const now = Date.now()
      const n = Number(block.number)
      // A load-balanced node can answer a block older than the last one: keep the height from going backwards.
      polls.push({ at: now, n: Math.max(n, polls.at(-1)?.n ?? 0) })
      while (polls.length > 2 && now - polls[0].at > SPAN_MS) polls.shift()
      return block
    }

    poll(ctx, 2_000, async () => {
      let block = await read()
      if (polls.length < 2) {
        await sleep(1_000, signal) // a second sample right away, so the first reading needs no full cadence
        block = await read(0)
      }
      const now = Date.now()
      const [prev, last] = polls.slice(-2)
      series.push({ t: now, v: ((last.n - prev.n) * 1000) / (last.at - prev.at) })
      while (series.length && now - series[0].t > SPAN_MS) series.shift()

      const ref = polls.find((p) => now - p.at <= AVG_MS) ?? polls[0]
      const bps = ref === last ? series.at(-1)!.v : ((last.n - ref.n) * 1000) / (last.at - ref.at)
      if (!Number.isFinite(bps)) return
      const fee = Number(block.baseFeePerGas ?? 0) / 1e9
      const every = bps > 0 ? `one block every ${fmtNum(1000 / bps)} ms, ` : ''
      set({
        at: Number(block.timestamp) * 1000,
        value: `${fmtNum(bps, 1)} blocks/s`,
        label: 'Robinhood Chain, last 30 s',
        answer: `Robinhood Chain is at block ${fmtNum(last.n)}, ${every}base fee ${fmtPrice(fee)} gwei.`,
        stats: [
          { label: 'Block', value: fmtNum(last.n) },
          { label: 'Base fee', value: `${fmtPrice(fee)} gwei` },
          { label: 'Transactions in block', value: count(block.transactions.length, 'empty') },
        ],
        series: series.slice(),
      })
    })

    return () => {}
  },
}

export default tool
