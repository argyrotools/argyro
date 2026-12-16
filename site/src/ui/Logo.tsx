import { useState } from 'react'

// A real logo for a coin, token or source. Tries each src in order (self-hosted first, then the source's own image);
// a letter badge only when every src failed.
// Sizes: 16 (inline), 20 (rows), 24 (plates, chips), 32 (tool page title).
export function Logo({ srcs, symbol, size = 20 }: { srcs: (string | undefined)[]; symbol: string; size?: number }) {
  const list = srcs.filter((s): s is string => !!s)
  const [i, setI] = useState(0)
  const style = { width: size, height: size, borderRadius: '50%', flex: 'none' as const }
  if (i >= list.length) {
    return (
      <span aria-hidden="true" style={{ ...style, display: 'inline-grid', placeItems: 'center', background: 'var(--surface-3)',
        color: 'var(--text-2)', fontSize: Math.round(size * 0.42), fontWeight: 600 }}>
        {symbol.slice(0, 2).toUpperCase()}
      </span>
    )
  }
  return (
    <img src={list[i]} alt="" width={size} height={size} loading="lazy" decoding="async" style={{ ...style, objectFit: 'cover' }}
      onError={() => setI(i + 1)} />
  )
}
