// Builds prompt/system.md from prompt/rules.md and the site's own source, so the builder's docs never drift from
// the code the tools run against.
import { readFileSync, writeFileSync } from 'node:fs'
import { isHiddenSymbol } from '../site/src/config.ts'

const SITE = new URL('../site/src/', import.meta.url)
const read = (p) => readFileSync(new URL(p, SITE), 'utf8')
const between = (text, from, to) => {
  const a = text.indexOf(from)
  const b = to ? text.indexOf(to, a + from.length) : text.length
  if (a < 0 || b < 0) throw new Error('marker not found: ' + from)
  return text.slice(a, b).trim()
}

const EXAMPLES = ['big-prints', 'eth-depth', 'launch-race', 'chain-pulse']

const parts = {
  CHAIN_BLOCK: '```ts\n' + between(read('data/robinhood.ts'), '// Hex fields', 'export const chainId') + '\n```',
  LIB: read('tools/lib.ts').trim(),
  FORMAT: read('ui/format.ts').trim(),
  CONTRACTS: between(read('contracts.ts'), '// ---------- Tool format v0', '// ---------- Shelf search'),
  EXAMPLES: EXAMPLES.map((s) => `\`src/tools/seed/${s}.ts\`:\n\n\`\`\`ts\n${read(`tools/seed/${s}.ts`).trim()}\n\`\`\``).join('\n\n'),
}

let out = readFileSync(new URL('prompt/rules.md', import.meta.url), 'utf8')
for (const [k, v] of Object.entries(parts)) out = out.replace(`{{${k}}}`, () => v)
if (/\{\{[A-Z_]+\}\}/.test(out)) throw new Error('unfilled placeholder')
// No launchpad's name may reach the prompt: the site's hidden-name check, word by word.
const leak = out.match(/[A-Za-z]+/g)?.find((w) => isHiddenSymbol(w))
if (leak) throw new Error('a launchpad name leaked into the prompt')
writeFileSync(new URL('prompt/system.md', import.meta.url), out)
console.log(`prompt/system.md: ${out.length} chars, ~${Math.round(out.length / 3.6)} tokens`)
