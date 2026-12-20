// Production build for Cloudflare Pages: the site (dist/) and the sandbox page as a site of its own (dist-sandbox/).
// The hosts below go into the build (VITE_*) and into both CSPs, so the page can reach exactly these and nothing
// else. Nothing secret goes in: the Turnstile site key is public.
//
//   SITE_ORIGINS=https://a.com,https://www.a.com   the site's own origins (they alone may frame the sandbox)
//   DATA_API=https://data.a.com                   the launch indexer
//   SANDBOX_URL=https://x.pages.dev/              where dist-sandbox/ is deployed (a different site from SITE_ORIGINS)
//   BUILDS_OPEN=1                                 optional: open builds from any sentence; then also
//   BUILD_API=https://build.a.com                 the build server
//   TURNSTILE_SITEKEY=0x...                       the bot check's site key
//   TOKEN_ADDRESS=0x...                           optional, at launch: shows the token's contract and holders
//   X_URL=https://x.com/...                       optional: the X account, once it exists
//   REPO_URL=https://github.com/...               optional: the public code, once it exists
//   HIDDEN_HASHES=0a1b2c3d,...                    optional: FNV-1a hashes of symbols the page never shows (config.ts)
//
// node scripts/release.mjs [--out dist] [--sandbox-out dist-sandbox]
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const SITE = fileURLToPath(new URL('../', import.meta.url))
const { values: opt } = parseArgs({
  options: { out: { type: 'string', default: SITE + 'dist' }, 'sandbox-out': { type: 'string', default: SITE + 'dist-sandbox' } },
})
const env = (k) => process.env[k]?.trim() ?? ''
const fail = (msg) => {
  console.error('release: ' + msg)
  process.exit(1)
}

const open = env('BUILDS_OPEN') === '1'
const missing = ['SITE_ORIGINS', 'DATA_API', 'SANDBOX_URL', ...(open ? ['BUILD_API', 'TURNSTILE_SITEKEY'] : [])].filter((k) => !env(k))
if (missing.length) fail('needs ' + missing.join(', '))
// https everywhere; plain http only for this machine (a local rehearsal).
const origin = (name, value) => {
  let u
  try {
    u = new URL(value)
  } catch {
    fail(`${name} is not a URL: ${value}`)
  }
  if (u.protocol !== 'https:' && !['127.0.0.1', 'localhost'].includes(u.hostname)) fail(`${name} must be https: ${value}`)
  return u.origin
}
const sites = env('SITE_ORIGINS').split(',').map((v) => origin('SITE_ORIGINS', v.trim()))
const data = origin('DATA_API', env('DATA_API'))
const sandbox = origin('SANDBOX_URL', env('SANDBOX_URL'))
const build = open ? origin('BUILD_API', env('BUILD_API')) : ''
if (sites.includes(sandbox)) fail('SANDBOX_URL must be a site of its own, not one of SITE_ORIGINS')
const token = env('TOKEN_ADDRESS').toLowerCase()
if (token && !/^0x[0-9a-f]{40}$/.test(token)) fail('TOKEN_ADDRESS is not an address: ' + token)
const link = (name, host) => {
  const v = env(name)
  if (v && new URL(origin(name, v)).hostname !== host) fail(`${name} must be on ${host}: ${v}`)
  return v
}
const xUrl = link('X_URL', 'x.com')
const repoUrl = link('REPO_URL', 'github.com')
const hidden = env('HIDDEN_HASHES')
if (hidden && !/^[0-9a-f]{8}(,[0-9a-f]{8})*$/.test(hidden)) fail('HIDDEN_HASHES must be 8-hex hashes, comma-separated')

const vars = {
  VITE_LAUNCH_API: data,
  VITE_SANDBOX_URL: env('SANDBOX_URL'),
  ...(open ? { VITE_BUILD_API: build, VITE_BUILDS_OPEN: '1', VITE_TURNSTILE_SITEKEY: env('TURNSTILE_SITEKEY') } : {}),
  ...(token && { VITE_TOKEN_ADDRESS: token }),
  ...(xUrl && { VITE_X_URL: xUrl }),
  ...(repoUrl && { VITE_REPO_URL: repoUrl }),
  ...(hidden && { VITE_HIDDEN_HASHES: hidden }),
}
const bin = (name) => SITE + 'node_modules/.bin/' + name
execFileSync(bin('tsc'), ['-p', SITE, '--noEmit'], { stdio: 'inherit' })
execFileSync(bin('vite'), ['build', '--outDir', opt.out, '--emptyOutDir'], { cwd: SITE, stdio: 'inherit', env: { ...process.env, ...vars } })

// The site's CSP gains the APIs, the sandbox's site and, with builds open, Turnstile.
const TURNSTILE = 'https://challenges.cloudflare.com'
const headersFile = opt.out + '/_headers'
const headers = readFileSync(headersFile, 'utf8')
const csp = headers.match(/Content-Security-Policy: (.+)/)?.[1]
if (!csp) fail('no Content-Security-Policy line in ' + headersFile)
const dirs = new Map(csp.split(';').map((d) => d.trim().split(/\s+/)).map(([k, ...v]) => [k, v]))
const add = (k, ...v) => dirs.set(k, [...new Set([...(dirs.get(k) ?? []), ...v.filter(Boolean)])])
add('connect-src', data, build)
add('img-src', data) // launch logos the indexer keeps (already https:, named for the record)
add('frame-src', sandbox, open && TURNSTILE, token && 'https://dexscreener.com') // the token's chart and trades
add('script-src', open && TURNSTILE)
const policy = [...dirs].map(([k, v]) => [k, ...v].join(' ')).join('; ')
writeFileSync(headersFile, headers.replace(csp, policy))
rmSync(opt.out + '/sandbox.html', { force: true }) // it is served from its own site

// Every page gets a head of its own (title, description, share card), so a link posted on X, Telegram or Discord
// previews that page. Pages serves /tools from tools.html and /t/x from t/x.html; the app still routes in the browser.
const home = sites[0]
const { SITE: CFG } = await import(SITE + 'src/config.ts')
const { HOME_TITLE, FEED_PAGE } = await import(SITE + 'src/content/copy.ts')
const { EX_TOOLS, EX_HOW, EX_TOKEN } = await import(SITE + 'src/explore/copy.ts')
const { TOOLS } = await import(SITE + 'src/tools/registry.ts')
const index = readFileSync(opt.out + '/index.html', 'utf8')
const homeText = index.match(/<meta name="description" content="([^"]*)"/)?.[1]
if (!homeText) fail('no description in index.html')
const esc = (t) => t.replace(/&(?!nbsp;)/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const pages = [
  ['/', HOME_TITLE, homeText],
  ['/tools', EX_TOOLS.title, EX_TOOLS.lead],
  ['/how', EX_HOW.title, EX_HOW.lead],
  ['/token', EX_TOKEN.title, EX_TOKEN.lead],
  ['/feed', `${CFG.name}: ${FEED_PAGE.title}`, FEED_PAGE.sub],
  ...TOOLS.map((t) => [`/t/${t.slug}`, `${CFG.name}: ${t.name}`, t.summary]),
]
for (const [path, title, text] of pages) {
  const url = home + path
  const tags = [
    `<link rel="canonical" href="${url}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="${CFG.name}" />`,
    `<meta property="og:title" content="${esc(title)}" />`,
    `<meta property="og:description" content="${esc(text)}" />`,
    `<meta property="og:url" content="${url}" />`,
    `<meta property="og:image" content="${home}/brand/og.jpg" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="${esc(HOME_TITLE)}" />`,
  ]
  // Functions, not strings, as replacements: copy like "$50k" must not read as a $-pattern.
  const html = index
    .replace(/<title>[^<]*<\/title>/, () => `<title>${esc(title)}</title>`)
    .replace(/<meta name="description" content="[^"]*"/, () => `<meta name="description" content="${esc(text)}"`)
    .replace('</head>', () => `    ${tags.join('\n    ')}\n  </head>`)
  const file = opt.out + (path === '/' ? '/index.html' : path + '.html')
  mkdirSync(file.slice(0, file.lastIndexOf('/')), { recursive: true })
  writeFileSync(file, html)
}
writeFileSync(opt.out + '/robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${home}/sitemap.xml\n`)
writeFileSync(
  opt.out + '/sitemap.xml',
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    pages.map(([path]) => `  <url><loc>${home + path}</loc></url>\n`).join('') +
    `</urlset>\n`,
)

// The sandbox's site: the same page at /, which only the site's own pages may frame.
const box = opt['sandbox-out']
rmSync(box, { recursive: true, force: true })
mkdirSync(box, { recursive: true })
copyFileSync(SITE + 'public/sandbox.html', box + '/index.html')
writeFileSync(box + '/_headers', `/*\n  Content-Security-Policy: frame-ancestors ${sites.join(' ')}\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n  X-Robots-Tag: noindex\n`)
writeFileSync(box + '/robots.txt', 'User-agent: *\nDisallow: /\n')

console.log(`\nrelease: builds ${open ? 'OPEN' : 'closed'}, token ${token || 'not set'}, X ${xUrl || 'not set'}, repo ${repoUrl || 'not set'}
  site    ${opt.out} (${pages.length} page heads)\n  sandbox ${box} (for ${sandbox})\n  CSP     ${policy}`)
