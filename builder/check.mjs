// Static checks on a built tool file: the site's own type check (its tsconfig, strict) and a lint that keeps the
// file inside the data kit. Unused names are warnings: the server can strip them, they never break a run.
// CLI: node check.mjs <file.ts>  -> JSON { ok, errors, warnings }
import { execFileSync } from 'node:child_process'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseAst } from '../site/node_modules/rolldown/dist/parse-ast-index.mjs'

const SITE = fileURLToPath(new URL('../site/', import.meta.url))
const TSC = SITE + 'node_modules/.bin/tsc'
const UNUSED = new Set(['6133', '6192', '6196', '6198', '6199', '6205'])
const ALLOWED = new Set(['../../contracts.ts', '../lib.ts', '../../ui/format.ts', '../../config.ts'])
const TYPES_ONLY = new Set(['../../data/robinhood.ts'])
const FORBIDDEN = new Set(['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'eval', 'Function', 'importScripts',
  'window', 'globalThis', 'self', 'document', 'localStorage', 'sessionStorage', 'indexedDB', 'caches', 'navigator',
  'location', 'postMessage', 'Worker', 'SharedWorker', 'setInterval', 'require', 'process', 'ethereum', 'opener', 'global'])

function typecheck(file) {
  const config = resolve(file, '..', `.check-${process.pid}.json`)
  writeFileSync(config, JSON.stringify({ extends: SITE + 'tsconfig.json', compilerOptions: { types: [], noEmit: true }, include: [], files: [file] }))
  let out = ''
  try {
    execFileSync(TSC, ['-p', config, '--pretty', 'false'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  } catch (e) {
    out = (e.stdout ?? '') + (e.stderr ?? '')
  } finally {
    rmSync(config, { force: true })
  }
  const errors = []
  const warnings = []
  for (const line of out.split('\n')) {
    const m = line.match(/^(.*?)\((\d+),(\d+)\): error TS(\d+): (.*)$/)
    if (!m) {
      if (line.trim() && !line.startsWith(' ')) errors.push(line.trim()) // a config or global error
      continue
    }
    if (resolve(m[1]) !== resolve(file)) continue // the site's own files are checked by the site
    ;(UNUSED.has(m[4]) ? warnings : errors).push(`${m[2]}:${m[3]} TS${m[4]}: ${m[5]}`)
  }
  return { errors, warnings }
}

export function lint(text) {
  const out = []
  // Directives that switch the type check off or pull in other types: the type check is half of this wall.
  if (/@ts-(ignore|nocheck|expect-error)|^\s*\/\/\/\s*</m.test(text)) out.push('1:1 type-check directives are not allowed')
  let ast
  try {
    ast = parseAst(text, { lang: 'ts' })
  } catch (e) {
    return ['does not parse: ' + e.message]
  }
  const at = (n) => {
    const before = text.slice(0, n.start).split('\n')
    return `${before.length}:${before.at(-1).length + 1}`
  }
  // Names the file declares itself (a local `const window = ...` shadows nothing a sandbox has).
  const own = new Set()
  const declare = (n) => {
    if (!n || typeof n.type !== 'string') return
    if (n.type === 'VariableDeclarator') bind(n.id)
    if (n.type === 'FunctionDeclaration' && n.id) own.add(n.id.name)
    if (/Function/.test(n.type)) (n.params ?? []).forEach(bind)
    for (const v of Object.values(n)) {
      if (Array.isArray(v)) v.forEach(declare)
      else if (v && typeof v === 'object') declare(v)
    }
  }
  const bind = (p) => {
    if (!p) return
    if (p.type === 'Identifier') own.add(p.name)
    else if (p.type === 'ObjectPattern') p.properties.forEach((q) => bind(q.value ?? q.argument))
    else if (p.type === 'ArrayPattern') p.elements.forEach(bind)
    else if (p.type === 'AssignmentPattern') bind(p.left)
    else if (p.type === 'RestElement') bind(p.argument)
    else if (p.type === 'TSParameterProperty') bind(p.parameter)
  }
  declare(ast)
  const visit = (n, parent) => {
    if (!n || typeof n.type !== 'string') return
    if (n.type === 'ImportDeclaration') {
      const from = n.source.value
      const typeOnly = n.importKind === 'type' || (n.specifiers.length && n.specifiers.every((s) => s.importKind === 'type'))
      if (TYPES_ONLY.has(from) && !typeOnly) out.push(`${at(n)} only types may be imported from ${from}`)
      else if (!ALLOWED.has(from) && !TYPES_ONLY.has(from)) out.push(`${at(n)} import from ${from} is not allowed`)
      return
    }
    if ((n.type === 'ExportNamedDeclaration' || n.type === 'ExportAllDeclaration') && n.source) out.push(`${at(n)} re-exports are not allowed`)
    if (n.type === 'ImportExpression') out.push(`${at(n)} dynamic import() is not allowed`)
    // `declare const process: any` names a global without binding it, which would hide it from the list below.
    if (n.declare === true || ['TSModuleDeclaration', 'TSDeclareFunction', 'TSImportEqualsDeclaration'].includes(n.type))
      out.push(`${at(n)} declare, namespace and import = are not allowed`)
    if (n.type === 'Identifier' && FORBIDDEN.has(n.name) && !own.has(n.name)) {
      const p = parent ?? {}
      const isKey = (p.type === 'MemberExpression' && p.property === n && !p.computed) ||
        (p.type === 'Property' && p.key === n && !p.computed && !p.shorthand) ||
        (['MethodDefinition', 'PropertyDefinition', 'TSPropertySignature', 'TSMethodSignature'].includes(p.type) && p.key === n)
      if (!isKey) out.push(`${at(n)} ${n.name} is not allowed: reach data through ctx.kit only`)
    }
    if (n.type === 'MemberExpression' && ((!n.computed && n.property.name === 'constructor') || (n.computed && n.property.value === 'constructor')))
      out.push(`${at(n)} .constructor is not allowed`)
    if (n.type === 'CallExpression' && n.callee.name === 'setTimeout' && typeof n.arguments[0]?.value === 'string')
      out.push(`${at(n)} setTimeout with a string is not allowed`)
    for (const v of Object.values(n)) {
      if (Array.isArray(v)) v.forEach((c) => visit(c, n))
      else if (v && typeof v === 'object') visit(v, n)
    }
  }
  visit(ast, null)
  return out
}

export function check(file) {
  const { errors, warnings } = typecheck(resolve(file))
  errors.push(...lint(readFileSync(file, 'utf8')).map((m) => 'lint ' + m))
  return { ok: errors.length === 0, errors, warnings }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(JSON.stringify(check(process.argv[2]), null, 2))
