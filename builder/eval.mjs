// The 16-question eval: every sentence through build(), one at a time, then a summary.
// node eval.mjs [--effort low] [--only q03,q07] [--tag run1]
import { writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { build } from './build.mjs'

const { values: o } = parseArgs({ options: { effort: { type: 'string', default: 'low' }, only: { type: 'string' }, tag: { type: 'string', default: 'run' } } })
globalThis.document = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} }
const { closestToGraduating } = await import('../site/src/tools/lib.ts')
const { launchpad } = await import('../site/src/data/launchpad.ts')

const Q = [
  ['q01', 'Which launches made their creators the most fees today?'],
  ['q02', 'Show every ETH swap over $5k on Robinhood Chain'],
  ['q03', 'Is ETH up or down on Robinhood Chain in the last hour?'],
  ['q04', 'How much USDG does it take to move ETH 2% on chain?'],
  ['q05', 'Are people net buying or selling ETH in the last 15 minutes?'],
  ['q06', 'Which creators are selling their own launches right now?'],
  ['q07', 'What does a swap cost in gas right now?'],
  ['q08', 'Which ETH pool on Robinhood Chain is busiest this hour?'],
  ['q09', 'Which launches traded the most volume in the last 24 h?'],
  ['q10', 'How fast is Robinhood Chain making blocks right now?'],
  ['q11', 'How busy is Robinhood Chain: transactions per block over the last minute'],
  ['q12', 'Which new launches got the most buyers in the last hour?'],
  ['q13', 'Show the 10 newest launches with their market caps'],
  ['q14', 'Which launches are closest to graduating?'],
  ['q15', 'How concentrated are the top 10 holders of {TOKEN}?', 'token'],
  ['q16', 'Which Hyperliquid perps pay the highest funding right now?', 'refuse'],
]

const only = o.only?.split(',')
const rows = []
for (const [id, text, kind] of Q) {
  if (only && !only.includes(id)) continue
  let sentence = text
  let token
  if (kind === 'token') {
    token = await closestToGraduating({ launches: { get: launchpad } })
    sentence = text.replace('{TOKEN}', token.symbol)
  }
  const r = await build(sentence, { id: `${o.tag}-${id}`, token, effort: o.effort })
  const pass = kind === 'refuse' ? r.refused : r.pass
  const firstTry = kind === 'refuse' ? r.refused && r.tries === 1 : r.firstTry
  const row = { id, sentence, pass, firstTry, tries: r.tries, refused: r.refused, llmS: +(r.llmMs / 1000).toFixed(1), cost: +r.cost.toFixed(4),
    answer: r.reading?.answer ?? r.reason, fails: (r.attempts.at(-1).fails ?? []).slice(0, 3) }
  rows.push(row)
  console.log(`${id} ${pass ? 'PASS' : 'FAIL'}${firstTry ? ' first-try' : ''} tries ${r.tries} llm ${row.llmS} s $${row.cost} | ${row.answer ?? ''} ${pass ? '' : '| ' + row.fails.join(' | ')}`)
}
const n = rows.length
const sum = (k) => rows.reduce((s, r) => s + r[k], 0)
const summary = {
  effort: o.effort, n, firstTry: rows.filter((r) => r.firstTry).length, pass: rows.filter((r) => r.pass).length,
  llmSecondsAvg: +(sum('llmS') / n).toFixed(1), costAvg: +(sum('cost') / n).toFixed(4), costMax: Math.max(...rows.map((r) => r.cost)), rows,
}
writeFileSync(`results/${o.tag}-summary.json`, JSON.stringify(summary, null, 2))
console.log(`\nfirst try ${summary.firstTry}/${n}, after repair ${summary.pass}/${n}, llm ${summary.llmSecondsAvg} s avg, $${summary.costAvg} avg, $${summary.costMax} max`)
