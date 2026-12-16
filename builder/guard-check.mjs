// Checks the walls around model-written code: the lint catches each escape below, and the live-test run blocks the
// same escapes at run time even if a file got past the lint. node guard-check.mjs (no LLM calls, ~20 s)
import assert from 'node:assert/strict'
import { rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { runTool } from './build.mjs'
import { lint } from './check.mjs'

const escapes = {
  declare: "declare const process: any\nexport default process.getBuiltinModule('node:net')",
  global: 'export default global.fetch',
  tsIgnore: '// @ts-ignore\nexport default 1',
  reference: '/// <reference types="node" />\nexport default 1',
  importEquals: "import net = require('node:net')\nexport default net",
  namespace: 'declare global { var x: number }\nexport default 1',
  dynamicImport: "export default import('node:net')",
  fetch: "export default fetch('https://example.com')",
  constructor: 'export default [].map.constructor',
}
for (const [name, src] of Object.entries(escapes)) assert.ok(lint(src).length > 0, 'lint missed: ' + name)
assert.deepEqual(lint("import { fmtNum } from '../../ui/format.ts'\nconst x = fmtNum(1)\nexport default x"), [], 'lint flags a clean file')

// Past the lint (as if it had a hole), each of these must still fail when the file loads in the test run.
const DIR = fileURLToPath(new URL('./work/src/tools/built/', import.meta.url))
const runtime = {
  localNetwork: "await (global as any).fetch('http://127.0.0.1:5173/')",
  rawSocket: "(global as any).process.getBuiltinModule('node:net')",
  codeFromString: "new (global as any).Function('return 1')()",
  childProcess: "await (global as any).process.getBuiltinModule('node:child_process')",
  builtinImport: "await import('node:net')",
  builtinStatic: "import 'node:fs'",
}
for (const [name, src] of Object.entries(runtime)) {
  const file = `${DIR}.guard-${name}.ts`
  writeFileSync(file, src + '\nexport default {}\n')
  try {
    const r = await runTool(file, 1, undefined, 1)
    assert.ok(r.ok === false && /does not load/.test(r.fails?.[0] ?? ''), `${name} was not blocked: ${JSON.stringify(r).slice(0, 200)}`)
    console.log(`${name}: blocked (${r.fails[0].slice(0, 90)})`)
  } finally {
    rmSync(file, { force: true })
  }
}
// And the kit's own hosts still answer through the guard.
const ok = `${DIR}.guard-allowed.ts`
writeFileSync(ok, "await (global as any).fetch('https://rpc.mainnet.chain.robinhood.com', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"eth_chainId\",\"params\":[]}' })\nexport default {}\n")
try {
  const r = await runTool(ok, 1, undefined, 1)
  assert.ok(!/does not load/.test(r.fails?.[0] ?? ''), 'the data kit host was blocked: ' + JSON.stringify(r).slice(0, 200))
  console.log('kit host: reachable')
} finally {
  rmSync(ok, { force: true })
}
console.log('guard ok')
