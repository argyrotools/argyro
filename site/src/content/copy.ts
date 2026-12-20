// Every static visible string on the site. Components import from here and never retype copy. Tool-specific
// sentences (answers, events) live in each tool file. {braces} are filled at render time with live values.
// Public copy rules: English, sentence case, plain words, UTC times. Data is named by its chain only. No launch dates,
// prices or multipliers, no hype words, nothing claimed before it works.

// The nav's links and the footer's link groups live with the explore pages (src/explore/copy.ts: EX_NAV, EX_FOOTER).
export const NAV = {
  home: 'Argyro',
  eth: { symbol: 'ETH', aria: 'ETH price on Robinhood\u00a0Chain, live' }, // Robinhood Chain runs on ETH
  menu: 'Menu',
  close: 'Close',
  github: 'GitHub',
  x: 'X',
} as const

export const HERO = {
  inputLabel: 'Describe the tool you want',
  placeholder: 'What do you want to watch?',
  placeholderToken: 'Paste a token address (0x…)',
  send: 'Ask',
  chipsLabel: 'Try one of these',
  chips: [
    { label: 'Closest to graduating', sentence: 'Which tokens are closest to graduating, and how fast?', slug: 'graduation-watch' },
    { label: 'Check a launch for farm wallets', sentence: 'Check a launch for farm wallets and top-heavy holders', slug: 'launch-check' },
    { label: 'Money in or out of launches', sentence: 'Is money going into or out of new launches right now?', slug: 'launch-flow' },
    { label: 'Biggest creator fees', sentence: 'Which launches made their creators the most fees in the last 24 h?', slug: 'creator-fees' },
  ],
  plateUpdated: '{time} UTC',
  plateStale: 'stale since {time} UTC',
  // Result line under the input, one per build phase.
  result: {
    matched: '{name} is live. It updates {cadence}.',
    open: 'Open the tool',
    needsInput: '{name} needs a token. Paste its address, or check {symbol}, the launch closest to graduating.',
    useSuggestion: 'Check {symbol}',
    noMatch: 'Nothing on the shelf answers that yet. Building new tools from any sentence is coming soon.',
    near: 'Closest on the shelf:',
    stages: {
      reading: 'Reading your sentence',
      data: 'Picking the data',
      writing: 'Writing the tool',
      testing: 'Testing it on live data',
      live: 'Live',
    },
    built: 'Built in {secs}\u00a0s. {name} is live and updates {cadence}.',
    failed: 'That one did not build. Try one question per sentence, or open a tool from the shelf.',
    limit: 'Free builds are used up for today. They come back at 00:00 UTC. Holders of 1,000,000 $ARGYRO get 50 a day.',
    limitHolder: 'Today’s builds are used up. They come back at 00:00 UTC.',
    botFailed: 'The browser check did not pass. Reload the page and try again.',
  },
} as const

// Holder sign-in, under the home's builder (hero/HoldBar.tsx). The numbers match builder/server.mjs and holder.mjs:
// 10 free builds a day, 50 for a wallet holding 1,000,000 $ARGYRO, on the bigger model.
export const HOLD = {
  idle: 'Free: 10 builds a day. Hold 1,000,000 $ARGYRO for 50 a day on the bigger model.',
  signIn: 'Sign in with wallet',
  asking: 'Check your wallet. It is a sign-in message: no gas, nothing to approve.',
  holder: 'Holder {short}: {cap} builds a day on the bigger model.',
  short: '{short} holds {tokens} $ARGYRO. Hold {need} for 50 builds a day.',
  buy: 'Buy on Pons',
  again: 'Check again',
  signOut: 'Sign out',
  noWallet: 'No wallet in this browser. Open argyro.io in your wallet app, or add a wallet extension.',
  failed: 'The sign-in did not go through. Try again.',
  retry: 'Try again',
} as const

// Cadence words for "{cadence}": pick by cadenceMs.
export const CADENCE = {
  message: 'on every trade',
  second: 'every second',
  seconds: 'every {n}\u00a0s',
  minute: 'every minute',
  minutes: 'every {n}\u00a0min',
  hour: 'every hour',
} as const

export const SHELF = {
  id: 'shelf',
  title: 'Every tool on the shelf, running now.',
  sub: 'Each one reads live data the moment you open this page. Open one to see its numbers, its data calls and its code.',
  filters: { all: 'All', launches: 'Launches', pools: 'ETH' },
  columns: { tool: 'Tool', answer: 'Answer now', reading: 'Reading', updates: 'Updates', last: 'Last update' },
  open: 'Open',
  foot: '{n} tools, all live in your browser. Times in UTC.',
} as const

export const FEED_PREVIEW = {
  id: 'feed',
  title: 'What the tools are catching.',
  sub: 'Big ETH swaps, buying and selling bursts, new launches and graduations, the moment a tool sees them.',
  since: 'Live in this browser since {time} UTC',
  now: 'Right now',
  more: 'Open the full feed',
} as const

export const FEED_PAGE = {
  title: 'Feed',
  sub: "Everything the shelf's tools catch, as it happens. Newest first. Times in UTC.",
  filters: [
    { key: 'all', label: 'All', slugs: [] as string[] },
    { key: 'prints', label: 'Big prints', slugs: ['big-prints'] },
    { key: 'launches', label: 'Launches', slugs: ['launch-race', 'launch-flow'] },
    { key: 'graduations', label: 'Graduations', slugs: ['graduation-watch'] },
    { key: 'flow', label: 'ETH flow', slugs: ['eth-flow', 'eth-price'] },
  ],
  empty: 'Nothing caught in this filter since {time} UTC. The tools are still watching.',
  running: 'Tools running on this page',
  changelog: 'Changelog',
} as const

export const TOOL_PAGE = {
  back: 'Tools',
  meta: { reads: 'Reads', updates: 'Updates', version: 'Version', by: 'Made by', parent: 'Remixed from' },
  house: 'Argyro team',
  built: 'The builder, from one sentence',
  sources: { robinhood: 'Robinhood\u00a0Chain', launches: 'Robinhood\u00a0Chain launches', pools: 'Robinhood\u00a0Chain ETH pools' },
  panels: { runs: 'How it runs', calls: 'Data calls', log: 'Run log', code: 'Code', more: 'More on the shelf' },
  showCode: 'Show all {n} lines',
  copyLink: 'Copy link',
  copied: 'Link copied',
  remix: 'Remix',
  alert: 'Alert me',
  soon: 'Soon',
  token: {
    label: 'Token address',
    placeholder: 'Paste a token address (0x…)',
    check: 'Check',
    default: 'Showing {symbol}, the launch closest to graduating.',
    invalid: 'That is not a token address. It starts with 0x and has 40 more characters.',
    missing: 'No launch at that address on Robinhood Chain.',
  },
  stale: 'No update for {s} s. Showing the last value, from {time} UTC.',
  error: '{source} is not answering. Trying again.',
} as const

export const TRACE = {
  id: 'how',
  title: 'From one sentence to a running tool.',
  sub: 'Follow a real tool from the shelf through its five steps. Every line below comes from this page, right now.',
  tools: ['launch-race', 'creator-fees', 'eth-price'],
  stages: {
    reading: 'Reading the sentence',
    data: 'Picking the data',
    writing: 'Writing the tool',
    testing: 'Testing it',
    live: 'Live',
  },
  detail: {
    reading: 'Matched {terms} to {name}, score {score}.',
    data: '{calls} data calls. First answer in {ms} ms.',
    writing: '{file}, {lines} lines, version {version}, sha {sha}.',
    testing: '{passed} of {total} checks passed: {list}.',
    live: 'Updating {cadence}. Last at {time} UTC, {ticks} updates since you opened this page.',
  },
  checks: {
    firstValue: 'first value in {s} s',
    kitOnly: 'only data-kit calls',
    finite: 'every number is real',
    hidden: 'hidden names filtered',
  },
  code: 'The code',
  note: 'Shelf tools are written by the Argyro team. Tools built from your own sentence go through the same five steps.',
} as const

export const DATA_KIT = {
  id: 'data',
  title: 'Tools read live markets. Nothing else.',
  sub: 'Every tool runs on public data, straight from the source. No keys, no wallet, no account.',
  sources: {
    robinhood: {
      name: 'Robinhood\u00a0Chain',
      lead: 'Blocks, tokens and swaps on chain 4663.',
      stats: { block: 'Latest block', speed: 'Blocks a second', fee: 'Base fee', txs: 'Transactions in block' },
    },
    launches: {
      name: 'Robinhood\u00a0Chain launches',
      lead: 'New launches, trades, holders and graduation progress.',
      stats: { launched: 'Launched in 24 h', swaps: 'Swaps in 24 h', graduating: 'Graduating now', delay: 'Data delay' },
    },
    pools: {
      name: 'Robinhood\u00a0Chain ETH pools',
      lead: 'ETH against USDG: price, swaps, depth and gas.',
      stats: { eth: 'ETH price', depth: 'Moves ETH 1%', swaps: 'Swaps in 1 h', swap: 'Swap cost' },
    },
  },
  calls: 'Tools may call',
  rulesTitle: 'House rules for every tool',
  rules: [
    'Calls only these three sources. The page blocks everything else.',
    'Shares every answer across the page, never one call per tool.',
    'Stays inside each source’s rate limits, with room to spare.',
    'If a source goes quiet, shows its last value, marked stale, with the time.',
    'Never asks for a wallet, a signature or a key.',
  ],
} as const

export const SOURCE = {
  id: 'source',
  title: 'Read every line.',
  subWithRepo: 'Argyro is open source under the MIT licence. Every tool’s code is on its page, and the whole site is in one repo.',
  subNoRepo: 'Argyro is open source under the MIT licence. Every tool’s code is on its page. The public repo is on the soon board.',
  tree: 'The site’s code',
  anatomy: 'Anatomy of a tool',
  run: 'Run it yourself',
  commands: ['cd site', 'npm install', 'npm run dev'],
  runNote: 'Node 20.19 or later. To read the live data instead of a local indexer, start it with VITE_LAUNCH_API=https://data.argyro.io. No keys needed: every source is public.',
  licence: 'Licence',
  licenceLine: 'MIT. Use it, change it, ship it.',
  github: 'View on GitHub',
  repoSoon: 'Public repo soon',
} as const

// Renders only when SITE.tokenAddress is set.
export const TOKEN = {
  id: 'token',
  title: '$ARGYRO',
  sub: 'The token of the tool agent, on Robinhood\u00a0Chain. Holding 1,000,000 raises your builds from 10 to 50 a day, on the bigger model.',
  stats: { holders: 'Holders', top10: 'Top 10 hold', contract: 'Contract' },
  copy: 'Copy address',
  copied: 'Address copied',
  check: 'Check it with Launch check',
  chart: 'Chart on DexScreener',
  explorer: 'View on the explorer',
  legal: '$ARGYRO is a token, not an investment, and can lose all of its value. It is not offered to US persons.',
  chain: 'Robinhood\u00a0Chain',
  buy: 'Buy $ARGYRO on Uniswap',
  buyPons: 'Buy on Pons',
  dex: 'DexScreener',
  scan: 'Blockscout',
  github: 'GitHub',
  chartTitle: 'Chart and trades',
  chartSub: 'The price, every trade and the holders, live from DexScreener.',
  chartFrame: '$ARGYRO chart and trades on DexScreener',
  safeTitle: 'Before you buy',
  safe: [
    'Check the address character by character. Copies with the same name appear after every launch.',
    'We post the address only here and on @ArgyroTools. We never DM an address or ask for a wallet’s keys.',
    'You don’t need $ARGYRO to use Argyro. Every live tool is free and needs no wallet.',
  ],
} as const

export const SOON = {
  id: 'soon',
  title: 'Shipping one by one.',
  sub: 'Live means you can use it on this page today. Soon means it is being built now.',
  live: 'Live',
  soon: 'Soon',
  // Real and buildable, one line each, no dates. Flip status to 'live' only with a changelog entry.
  items: [
    { status: 'live', text: 'Live tools on Robinhood\u00a0Chain data, free, in your browser.' },
    { status: 'live', text: 'Ask in plain words and open the tool that answers it.' },
    { status: 'live', text: 'A page for every tool, with its numbers, data calls and code.' },
    { status: 'live', text: 'A live feed of what the tools are catching.' },
    { status: 'live', text: 'Share any tool with one link.' },
    { status: 'soon', builds: true, text: 'Build a new tool from any sentence in about 30 seconds.' },
    { status: 'soon', text: 'Publish your tool to the shelf for anyone to run.' },
    { status: 'soon', text: 'Remix any tool, with credit kept to the original.' },
    { status: 'soon', text: 'Paste a wallet and get tools about your own positions.' },
    { status: 'soon', text: 'Alerts: a tool pings your phone when its rule hits.' },
    { status: 'soon', text: 'Nightly checks that repair broken tools, with a public log.' },
    { status: 'live', text: 'Hold $ARGYRO for more builds a day.' },
    { status: 'soon', text: 'Keep a tool awake around the clock by burning $ARGYRO.' },
    { status: 'soon', text: 'Every published tool committed to a public repo.' },
    { status: 'soon', text: 'A live card for each tool when you share it on X.' },
    { status: 'soon', text: 'Embed a live tool on your own token’s page.' },
  ] as { status: 'live' | 'soon'; builds?: true; text: string }[], // builds: live once SITE.buildsOpen
} as const

export const FAQ = {
  id: 'faq',
  title: 'Questions',
  items: [
    {
      q: 'What is Argyro?',
      a: 'A tool agent for Robinhood\u00a0Chain. You say what you want to watch, in one sentence, and get a small live tool that answers it. The tool keeps running.',
    },
    {
      q: 'What can I ask for?',
      a: 'Anything you would watch on a screen: new launches, graduation progress, holder spread, creator fees, big ETH swaps, buying and selling, pool depth, gas. Start with the examples on the home page, or open the shelf.',
    },
    {
      q: 'Is it free? Do I need a wallet?',
      a: 'It is free: 10 builds a day with no wallet, no sign-up and no install. Tools run in your browser on public data. A wallet holding 1,000,000 $ARGYRO can sign in for 50 builds a day on the bigger model.',
    },
    {
      q: 'Where does the data come from?',
      a: "Straight from the chain: Robinhood\u00a0Chain's public RPC, and the launches and ETH pools on Robinhood\u00a0Chain, read off the chain itself. Times are in UTC. If a source goes quiet, the tool shows its last value, marked stale.",
    },
    {
      q: 'Can a tool touch my wallet?',
      a: 'No. Tools only read market data. They never connect a wallet, never ask for a signature and never move funds. The one signature on this site is the holder sign-in under the builder, and you choose it: a message, not a transaction, with no gas and nothing to approve.',
    },
    {
      q: 'What happens when I ask for something new?',
      a: 'Today Argyro opens the tool on the shelf that answers your sentence. Building new tools from any sentence is next on the soon board.',
      // Shown instead of a once SITE.buildsOpen.
      open: 'If a tool on the shelf already answers your sentence, Argyro opens it. If not, it writes a new tool, tests it on live data and opens it, in about 30 seconds.',
    },
    {
      q: 'What is $ARGYRO for?',
      a: 'Holding 1,000,000 $ARGYRO raises your builds from 10 to 50 a day, on the bigger model: sign in with your wallet under the builder. Burning it to keep a tool awake around the clock is on the soon board. $ARGYRO is a token, not an investment, and can lose all of its value. It is not offered to US persons.',
    },
    {
      q: 'Is the code open?',
      a: 'Every tool’s code is readable on its own page, and the build trace above walks through one line by line. The public repo, under the MIT licence, is on the soon board.',
      repo: 'Yes. The site, the build server and the indexer are in one public repo under the MIT licence, and every tool’s code is also readable on its own page. The build trace above walks through one line by line.',
    },
  ],
} as const

export const FOOTER = {
  ask: 'Ask for a tool.',
  tagline: 'Live tools for Robinhood\u00a0Chain.',
  follow: 'Follow', // group shown only when SITE.xUrl or SITE.repoUrl is set
  data: 'Market data read from Robinhood\u00a0Chain itself. All times UTC.',
  legal: 'Nothing here is financial advice. Not affiliated with Robinhood\u00a0Chain.',
  copyright: '© 2026 Argyro contributors. MIT licence.',
} as const

// Real releases only, newest first, dates in UTC (YYYY-MM-DD). Empty until the first release; empty = the feed page
// hides its changelog block (never a placeholder entry).
export const CHANGELOG: { date: string; text: string }[] = [
  { date: '2026-12-20', text: 'Holders build more: a wallet holding 1,000,000 $ARGYRO signs in once (no gas, nothing to approve) and gets 50 builds a day on the bigger model. Free stays at 10.' },
]

// ---------- The home: one screen, four chapters ----------
// Headlines carry ONE accent phrase: lead + accent (magenta) + tail. {n} = the number of tools on the shelf.
// The home's tab title; index.html carries the same words for the first paint, and other pages hand it back on leaving.
export const HOME_TITLE = 'Argyro: ask for a tool, it stays live'

export const HOME = {
  chaptersLabel: 'Chapters',
  counter: '{n} / {total}',
  chapters: [
    {
      id: 'ask',
      tab: 'Ask',
      headline: { lead: 'Ask for a tool. It ', accent: 'stays live', tail: '.' },
      secondary: { label: 'Explore the shelf', href: '/tools' },
      shelf: 'Live on the shelf',
    },
    {
      id: 'tools',
      tab: 'Live tools',
      headline: { lead: '{n} tools on the shelf, ', accent: 'all running now', tail: '.' },
      sub: 'Launches, graduations, creator fees, big ETH swaps, flow and depth, read live from Robinhood\u00a0Chain.',
      primary: { label: 'Open the shelf', href: '/tools' },
      secondary: { label: 'See what they caught', href: '/feed' },
      picked: 'Live {time} UTC',
    },
    {
      id: 'source',
      tab: 'Open source',
      headline: { lead: 'Every tool is ', accent: 'one file you can read', tail: '.' },
      sub: 'The question it answers, the data it may call and how it draws, in plain TypeScript. MIT licence.',
      primary: { label: 'View on GitHub' },
      repoSoon: 'Public repo soon',
      secondary: { label: 'How it works', href: '/how' },
      lines: '{n} lines',
      sha: 'SHA-256',
      licence: 'MIT',
      open: 'Open its page',
    },
    {
      id: 'token',
      tab: '$ARGYRO',
      headline: { lead: 'The token of the tool agent. ', accent: 'Its uses open one at a time', tail: '.' },
      sub: 'On Robinhood\u00a0Chain. Each use moves from Soon to Live as it ships.',
      primary: { label: 'What’s coming', href: '/token' },
      secondary: { label: 'Follow on X' },
      faq: { label: 'Read the FAQ', href: '/how#faq' },
      picked: 'being built now',
      chain: 'Robinhood\u00a0Chain', // the live chain line: its pace and base fee, read by the chain pulse tool
    },
  ],
  // What the argyro cursor types on the first screen: a question a shelf tool answers, which then lands live.
  demo: 'Which launch pulls real buyers?',
  agent: 'argyro',
  strip: {
    label: 'Live now',
    block: 'Robinhood\u00a0Chain block',
    volume: 'ETH swapped in 1\u00a0h',
    depth: 'Moves ETH 1%',
    swap: 'Swap cost',
    launched: 'launched {age} ago',
    gradToday: 'Graduated today',
    gradLast: 'Last graduation',
    ago: '{age} ago',
  },
  footer: {
    line: '© 2026 Argyro contributors. Not financial advice. Times in UTC.',
    links: [
      { label: 'How it works', href: '/how' },
      { label: 'Feed', href: '/feed' },
    ],
  },
} as const
