// The site's icons: one line style, 1.5 px stroke on a 20 px grid, currentColor.
// No icon library and no emoji anywhere. Brand marks (GitHub, X) are the official shapes.
// Usage: <Icon name="arrow-right" /> (decorative, aria-hidden) or <Icon name="copy" label="Copy address" />.

const LINE = {
  'arrow-right': 'M4 10h12M11 5l5 5-5 5',
  'arrow-up-right': 'M6 14 14 6M7.5 6H14v6.5',
  'arrow-up': 'M10 16V4M5 9l5-5 5 5',
  copy: 'M7 7V4.75C7 4.34 7.34 4 7.75 4h7.5c.41 0 .75.34.75.75v7.5c0 .41-.34.75-.75.75H13M4.75 7h7.5c.41 0 .75.34.75.75v7.5c0 .41-.34.75-.75.75h-7.5a.75.75 0 0 1-.75-.75v-7.5c0-.41.34-.75.75-.75Z',
  check: 'M4.5 10.5 8 14l7.5-8',
  search: 'M9 15A6 6 0 1 0 9 3a6 6 0 0 0 0 12ZM13.5 13.5 17 17',
  close: 'M5 5l10 10M15 5 5 15',
  menu: 'M3.5 6.5h13M3.5 13.5h13',
  'chevron-down': 'M5.5 8 10 12.5 14.5 8',
  code: 'M7 6 3 10l4 4M13 6l4 4-4 4',
  clock: 'M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM10 6.5V10l2.5 1.5',
} as const

const FILLED = {
  // GitHub mark (octicons, MIT), 16 px grid scaled to 20.
  github: {
    box: '0 0 16 16',
    d: 'M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z',
  },
  // X mark.
  x: {
    box: '0 0 24 24',
    d: 'M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231Zm-1.161 17.52h1.833L7.084 4.126H5.117Z',
  },
} as const

export type IconName = keyof typeof LINE | keyof typeof FILLED

export function Icon({ name, size = 20, label }: { name: IconName; size?: number; label?: string }) {
  const a11y = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true as const }
  if (name in FILLED) {
    const f = FILLED[name as keyof typeof FILLED]
    return (
      <svg width={size} height={size} viewBox={f.box} fill="currentColor" {...a11y}>
        <path d={f.d} />
      </svg>
    )
  }
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.5}
      strokeLinecap="round" strokeLinejoin="round" {...a11y}>
      <path d={LINE[name as keyof typeof LINE]} />
    </svg>
  )
}
