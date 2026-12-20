// Strings for the explore pages (/tools, /how, /token) and the frame around them (nav links, footer links).
// Owned by the explore pages; the home's and the shared strings stay in src/content/copy.ts.
// Public copy rules: English, sentence case, plain words, UTC times. Data is named by its chain only. No launch dates,
// prices or multipliers, no hype words, nothing claimed before it works.

export const EX_NAV = {
  links: [
    { label: 'Tools', href: '/tools' },
    { label: 'Feed', href: '/feed' },
    { label: 'How it works', href: '/how' },
    { label: '$ARGYRO', href: '/token' },
  ],
  cta: { label: 'Ask for a tool', href: '/' },
  label: 'Main',
} as const

export const EX_FOOTER = {
  groups: [
    {
      title: 'Product',
      links: [
        { label: 'Tools', href: '/tools' },
        { label: 'Feed', href: '/feed' },
        { label: 'How it works', href: '/how' },
        { label: 'Soon', href: '/token#soon' },
      ],
    },
    {
      title: 'Open',
      links: [
        { label: 'Source', href: '/how#source' },
        { label: 'Data', href: '/how#data' },
        { label: 'FAQ', href: '/how#faq' },
        { label: '$ARGYRO', href: '/token' },
      ],
    },
  ],
} as const

// The same four facts under every explore page's lead.
export const EX_FACTS = ['Free', 'No wallet', 'Runs in your browser', 'MIT'] as const

export interface PageCopy {
  title: string // the tab title
  h1: readonly string[] // each starts its own line
  lead: string
  primary: { label: string; href: string }
  secondary: { label: string; href: string }
  band: string // aria-label of the live plates under the head
}

export const EX_TOOLS: PageCopy = {
  title: 'Argyro: tools',
  h1: ['Pick a question.', 'The tool is already running.'],
  lead: 'Each tool answers one question about Robinhood\u00a0Chain from live data, and keeps the answer current while the page is open.',
  primary: { label: 'Ask for a tool', href: '/' },
  secondary: { label: 'Open the live feed', href: '/feed' },
  band: 'Tools on the shelf, live',
}

export const EX_HOW: PageCopy = {
  title: 'Argyro: how it works',
  h1: ['How one sentence', 'becomes a live tool.'],
  lead: 'Follow a real tool through its five steps, see the only three sources it may call, and read its code line by line.',
  primary: { label: 'Read the code', href: '#source' },
  secondary: { label: 'Open the shelf', href: '/tools' },
  band: 'The tools this page follows, live',
}

export const EX_TOKEN: PageCopy = {
  title: 'Argyro: $ARGYRO',
  h1: ['$ARGYRO,', 'the token of the tool agent.'],
  lead: 'It lives on Robinhood\u00a0Chain. Holding 1,000,000 raises your builds from 10 to 50 a day, on the bigger model. Burning it will keep a tool awake around the clock.',
  primary: { label: 'See what’s coming', href: '#soon' },
  secondary: { label: 'Questions', href: '/how#faq' },
  band: 'Robinhood\u00a0Chain tools, live',
}

// A missing page, and a /t/ link to no tool: the same head, so a wrong link still lands on live plates.
export const EX_MISSING: PageCopy = {
  title: 'Argyro: page not found',
  h1: ['This page does not exist.'],
  lead: 'The link may be old or mistyped. Every tool that runs today is on the shelf.',
  primary: { label: 'Back to Argyro', href: '/' },
  secondary: { label: 'Open the shelf', href: '/tools' },
  band: 'Tools on the shelf, live',
}

export const EX_NO_TOOL: PageCopy = {
  ...EX_MISSING,
  title: 'Argyro: no tool by that name',
  h1: ['No tool by that name.'],
  primary: { label: 'Open the shelf', href: '/tools' },
  secondary: { label: 'Ask for a tool', href: '/' },
}

// /token's second button when SITE.xUrl is set.
export const EX_FOLLOW = 'Follow on X'

// /token: the launch tools, live. Before the token exists they read the launch closest to graduating.
export const EX_CHECK = {
  id: 'check',
  title: 'Check any launch in one look.',
  sub: 'Launch check scores a launch’s health and Top holders shows who holds it. Both take any Robinhood\u00a0Chain launch address. Here they read the launch closest to graduating.',
  subToken: 'Launch check and Top holders, reading $ARGYRO live. Paste any other launch address on their pages.',
} as const
