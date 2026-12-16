// Bundles a built tool with the sandbox worker runtime (site/src/tools/sandbox/worker.ts) into one script the
// sandbox page can start as a worker. The tool's helpers (lib, format, config) go in with it.
// CLI: node bundle.mjs <tool.ts> [out.js]
import { rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { rolldown } from '../site/node_modules/rolldown/dist/index.mjs'

const WORKER = fileURLToPath(new URL('../site/src/tools/sandbox/worker.ts', import.meta.url))

export async function bundle(file) {
  const abs = resolve(file)
  const entry = resolve(dirname(abs), `.entry-${process.pid}-${basename(abs)}`)
  writeFileSync(entry, `import tool from './${basename(abs)}'\nimport { startWorker } from '${WORKER}'\nstartWorker(tool)\n`)
  try {
    const b = await rolldown({ input: entry, platform: 'browser', treeshake: true, logLevel: 'silent' })
    const { output } = await b.generate({ format: 'iife', minify: true })
    await b.close()
    return output[0].code
  } finally {
    rmSync(entry, { force: true })
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const code = await bundle(process.argv[2])
  if (process.argv[3]) writeFileSync(process.argv[3], code)
  console.log(`${code.length} bytes; fetch( in bundle: ${/\bfetch\(/.test(code)}`)
}
