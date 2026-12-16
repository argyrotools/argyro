// One build: the model writes the tool from one sentence, the checker and a live run test it, and failures go back
// to the model for repair. The model runs through the `claude` CLI in print mode (`claude -p`).
// node build.mjs "<sentence>" [--id q01] [--input 0x...] [--model haiku] [--effort low] [--repairs 2] [--secs 25]
import { execFile, spawn } from 'node:child_process'
import { copyFileSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { check } from './check.mjs'

const HERE = fileURLToPath(new URL('./', import.meta.url))

// Built tools are written to work/src/tools/built/, next to links into the site's source, so a tool's relative
// imports ('../lib.ts', '../../ui/format.ts') resolve in the test run exactly as they will on the site.
const SITE_SRC = fileURLToPath(new URL('../site/src/', import.meta.url))
mkdirSync(HERE + 'work/src/tools/built', { recursive: true })
mkdirSync(HERE + 'results', { recursive: true })
for (const p of ['config.ts', 'contracts.ts', 'data', 'ui', 'tools/lib.ts', 'tools/sandbox']) {
  try {
    symlinkSync(SITE_SRC + p, HERE + 'work/src/' + p)
  } catch (e) {
    if (e.code !== 'EEXIST') throw e
  }
}
const SYSTEM = readFileSync(HERE + 'prompt/system.md', 'utf8')
const SCHEMA = {
  type: 'object',
  properties: { decision: { type: 'string', enum: ['build', 'refuse'] }, reason: { type: 'string' }, file: { type: 'string' } },
  required: ['decision', 'reason', 'file'],
  additionalProperties: false,
}

// Public builds run the CLI from a config folder of its own, which holds no login: the API key reaches it only
// through apiKeyHelper, so a missing or refused key fails the build instead of quietly using another login.
// (The CLI ignores ANTHROPIC_API_KEY itself unless that key was approved in its interactive prompt.)
const KEY_CONFIG = HERE + '.claude-api/'

function claude(prompt, { model, effort, key }) {
  return new Promise((done) => {
    // Dev builds use the CLI's own login, never the shell's API keys. The bot check's secret never reaches the child.
    const env = { ...process.env }
    delete env.ANTHROPIC_API_KEY
    delete env.OPENAI_API_KEY
    delete env.TURNSTILE_SECRET
    const keyArgs = []
    if (key) {
      mkdirSync(KEY_CONFIG, { recursive: true })
      Object.assign(env, { ARGYRO_API_KEY: process.env.ANTHROPIC_API_KEY ?? '', CLAUDE_CONFIG_DIR: KEY_CONFIG })
      keyArgs.push('--settings', JSON.stringify({ apiKeyHelper: 'printenv ARGYRO_API_KEY' }))
    }
    const args = ['-p', '--model', model, '--effort', effort, '--output-format', 'json', '--tools', '', '--strict-mcp-config',
      '--setting-sources', '', ...keyArgs, '--no-session-persistence', '--disable-slash-commands', '--system-prompt', SYSTEM,
      '--json-schema', JSON.stringify(SCHEMA)]
    const t0 = Date.now()
    const p = spawn('claude', args, { env, stdio: ['pipe', 'pipe', 'pipe'] })
    let out = ''
    let err = ''
    p.stdout.on('data', (d) => (out += d))
    p.stderr.on('data', (d) => (err += d))
    const timer = setTimeout(() => p.kill('SIGTERM'), 300_000)
    p.on('close', (code) => {
      clearTimeout(timer)
      const ms = Date.now() - t0
      try {
        const j = JSON.parse(out)
        done({
          ms, apiMs: j.duration_api_ms, ok: !j.is_error && !!j.structured_output, answer: j.structured_output,
          cost: j.total_cost_usd, usage: j.usage, models: Object.keys(j.modelUsage ?? {}),
          error: j.is_error || !j.structured_output ? String(j.result ?? j.subtype).slice(0, 300) : undefined,
        })
      } catch {
        done({ ms, ok: false, error: `exit ${code}: ${(err || out).slice(0, 300)}` })
      }
    })
    p.stdin.end(prompt)
  })
}

// The live test runs the model's code in a child Node with no environment (no keys) and Node's permission model:
// network for the kit, reads of the site source, run.mjs and work/ only, no writes, no child processes, no workers,
// no code from strings. run.mjs also narrows the network to the data kit's hosts and refuses built-in modules.
// Known limit: local stand-in; production tests in a real browser sandbox (the same one visitors run tools in).
const ROOT = fileURLToPath(new URL('../', import.meta.url))
export const runTool = (file, secs, input, first = secs - 5) =>
  new Promise((done) => {
    const args = ['--no-warnings', '--disallow-code-generation-from-strings', '--permission', '--allow-net', `--allow-fs-read=${ROOT}site/src/*`, `--allow-fs-read=${HERE}run.mjs`, `--allow-fs-read=${HERE}work/*`,
      HERE + 'run.mjs', file, '--secs', String(secs), '--first', String(first), ...(input ? ['--input', input] : [])]
    execFile('node', args, { env: { PATH: process.env.PATH }, timeout: (secs + 30) * 1000, maxBuffer: 4e6 }, (e, stdout) => {
      try {
        done(JSON.parse(stdout.trim().split('\n').at(-1)))
      } catch {
        done({ ok: false, fails: ['the run crashed: ' + (e?.message ?? 'no report').slice(0, 300)] })
      }
    })
  })

const ask = (sentence, token) =>
  `Sentence: "${sentence}"\n` + (token ? `Token: ${token.address} (${token.symbol}), the launch token the person means.\n` : '')

function repairPrompt(sentence, token, file, fails, last) {
  const reading = last ? `\nIts last reading was: ${JSON.stringify({ value: last.value, label: last.label, answer: last.answer, stats: last.stats })}\n` : ''
  return ask(sentence, token) +
    `\nYou wrote the file below for this sentence. It failed its test:\n${fails.map((f) => '- ' + f).join('\n')}\n${reading}` +
    `\nFix every failure and answer with the whole corrected file (decision "build"), or refuse if the kit cannot answer it.\n\n${file}`
}

// What a visitor reads when a check fails: fixed words, never the raw message, which can carry compiler text and
// file paths on this machine. The raw message stays in results/<id>.json.
const PLAIN = [
  [/\bTS\d+\b/, 'a type error'],
  [/^lint does not parse/, 'a syntax error'],
  [/^(lint |blocked )/, 'a call the sandbox does not allow'],
  [/^meta: /, 'a missing tool field'],
  [/^no reading in/, 'a missing answer'],
  [/^first reading took/, 'a slow first answer'],
  [/^reading: /, 'a reading that did not check out'],
]
export const plain = (msg = '') => PLAIN.find(([re]) => re.test(msg))?.[1] ?? 'an error while running'

export async function build(sentence, { id = 'x', token, model = 'haiku', effort = 'low', repairs = 2, secs = 25, first, key = false, onStage = () => {} } = {}) {
  const file = `${HERE}work/src/tools/built/${id}.ts`
  const attempts = []
  let prompt = ask(sentence, token) + '\nBuild the tool, or refuse.'
  for (let i = 0; i <= repairs; i++) {
    onStage('data', 'The data kit: Robinhood Chain, its launches and its ETH pools.')
    onStage('writing', i === 0 ? 'Writing the tool.' : `Fixing ${plain(attempts.at(-1).fails[0])}.`)
    const llm = await claude(prompt, { model, effort, key })
    const a = { llmMs: llm.ms, apiMs: llm.apiMs, cost: llm.cost, usage: llm.usage, models: llm.models }
    attempts.push(a)
    if (!llm.ok) {
      a.fails = ['model call failed: ' + llm.error]
      break
    }
    a.decision = llm.answer.decision
    a.reason = llm.answer.reason
    if (a.decision === 'refuse') break
    writeFileSync(file, llm.answer.file)
    copyFileSync(file, `${HERE}results/${id}.a${i}.ts`)
    onStage('writing', `${llm.answer.file.split('\n').length} lines of TypeScript in ${(llm.ms / 1000).toFixed(1)} s.`)
    const t = Date.now()
    a.check = check(file)
    a.checkMs = Date.now() - t
    onStage('testing', a.check.ok ? 'Type check and kit-only check passed.' : `Found ${plain(a.check.errors[0])}.`)
    if (a.check.ok) a.run = await runTool(file, secs, token?.address, first)
    for (const line of a.run?.answered ?? []) {
      const [call, ms] = line.split(/: (?=\d+ ms$)/)
      onStage('data', `${call}. First answer in ${ms}.`, parseInt(ms))
    }
    if (a.run) onStage('testing', a.run.ok ? `First value in ${(a.run.firstMs / 1000).toFixed(1)} s, every number real.` : `Found ${plain(a.run.fails[0])}.`)
    a.fails = a.check.ok ? a.run.fails : a.check.errors
    a.pass = a.check.ok && a.run.ok
    if (a.pass) break
    if (i < repairs) prompt = repairPrompt(sentence, token, llm.answer.file, a.fails, a.run?.last)
  }
  const last = attempts.at(-1)
  const result = {
    id, sentence, token, model, effort,
    refused: last.decision === 'refuse', reason: last.reason,
    pass: !!last.pass, firstTry: !!attempts[0].pass, tries: attempts.length,
    llmMs: attempts.reduce((s, a) => s + (a.llmMs ?? 0), 0),
    cost: attempts.reduce((s, a) => s + (a.cost ?? 0), 0),
    reading: last.run?.last ? { value: last.run.last.value, label: last.run.last.label, answer: last.run.last.answer } : undefined,
    meta: last.run?.meta, file: last.pass ? file : undefined,
    attempts,
  }
  writeFileSync(`${HERE}results/${id}.json`, JSON.stringify(result, null, 2))
  return result
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values: o, positionals } = parseArgs({
    allowPositionals: true,
    options: { id: { type: 'string' }, input: { type: 'string' }, symbol: { type: 'string' }, model: { type: 'string' },
      effort: { type: 'string' }, repairs: { type: 'string' }, secs: { type: 'string' } },
  })
  const res = await build(positionals[0], {
    id: o.id, model: o.model, effort: o.effort, repairs: o.repairs && Number(o.repairs), secs: o.secs && Number(o.secs),
    token: o.input ? { address: o.input, symbol: o.symbol ?? '?' } : undefined,
  })
  const { attempts, ...head } = res
  console.log(JSON.stringify(head, null, 2))
  for (const [i, a] of attempts.entries()) console.log(`try ${i + 1}: ${a.decision ?? '-'} ${a.pass ? 'PASS' : 'fail'} llm ${(a.llmMs / 1000).toFixed(1)} s $${(a.cost ?? 0).toFixed(4)} ${a.models?.join(',')} | ${(a.fails ?? []).slice(0, 4).join(' | ')}`)
}
