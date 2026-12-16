import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { isShowable } from '../config.ts'
import { HOME } from '../content/copy.ts'
import { launchpad } from '../data/launchpad.ts'
import { useSourceHealth } from '../data/health.ts'
import { Tick } from '../sections/bits.tsx'
import { ETH, short, type CardPage, type LaunchCard } from '../tools/lib.ts'
import { Logo } from '../ui/Logo.tsx'
import { dirOf, fill, fmtAge, fmtNum, fmtPct, fmtPrice, fmtUsd } from '../ui/format.ts'

// The bottom strip: live numbers, never partner logos, all from Robinhood Chain. The latest block; the newest launch
// with its real logo; graduations today; ETH's price in the chain's own pools, what was swapped in the last hour, the
// money it takes to move ETH 1% and what a swap costs. It scrolls at about 30 px/s and pauses on hover. Every call is
// one the shelf tools make too, through the same caches.

const T = HOME.strip

// The newest launch with a logo (the launch API only passes https ones), and today's graduations (UTC) or the last one.
function useLaunches() {
  const [state, setState] = useState<{ newest?: LaunchCard; grads?: LaunchCard[] }>({})
  useEffect(() => {
    let alive = true
    const load = async () => {
      if (document.visibilityState === 'hidden') return
      const [fresh, grad] = await Promise.allSettled([
        launchpad<CardPage>('/api/tokens?sort=new&limit=100&page=1', 5_000),
        launchpad<CardPage>('/api/tokens?sort=graduated&limit=5', 30_000),
      ])
      if (!alive) return
      setState((s) => ({
        newest: fresh.status === 'fulfilled'
          ? fresh.value.tokens.find((c) => isShowable(c) && c.imageUrl) ?? s.newest : s.newest,
        grads: grad.status === 'fulfilled' ? grad.value.tokens.filter((c) => isShowable(c) && c.graduation.graduatedAt) : s.grads,
      }))
    }
    load()
    const id = window.setInterval(load, 15_000)
    return () => {
      alive = false
      clearInterval(id)
    }
  }, [])
  return state
}

const startOfDayUtc = (ms: number) => {
  const d = new Date(ms)
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
}

function Change({ pct }: { pct?: number }) {
  return <span className={'home-strip-ch num ' + (pct === undefined ? '' : dirOf(pct))}>{pct === undefined ? '' : fmtPct(pct, 2, true)}</span>
}

export function Strip() {
  const { robinhood: { block }, pools } = useSourceHealth()
  const eth = pools.eth
  const { newest, grads } = useLaunches()
  // The loop's speed is set from the list's width once its numbers are in, or after 4 s whatever came.
  const [late, setLate] = useState(false)
  useEffect(() => {
    const t = window.setTimeout(() => setLate(true), 4000)
    return () => {
      clearTimeout(t)
    }
  }, [])
  const now = Date.now()
  const today = grads?.filter((c) => (c.graduation.graduatedAt ?? 0) >= startOfDayUtc(now)) ?? []
  const last = grads?.[0]

  const usd = (label: string, v: number | undefined, key: string) => (
    <li key={key}>
      <span className="home-strip-label">{label}</span>
      <span className="home-strip-v">{v !== undefined && <Tick value={fmtUsd(v)} />}</span>
    </li>
  )

  // The chain itself first (its block, the newest launch, graduations), then ETH, the coin it runs on.
  const items: ReactNode[] = [
    <li key="block">
      <Logo srcs={['/logos/sources/robinhood-chain.svg']} symbol="Robinhood Chain" size={16} />
      <span className="home-strip-label">{T.block}</span>
      <span className="home-strip-v home-strip-block">{block !== undefined && <Tick value={fmtNum(block)} />}</span>
    </li>,
    newest && (
      <li key="newest">
        <Logo srcs={[newest.imageUrl ?? undefined]} symbol={newest.symbol} size={16} />
        <span className="home-strip-sym">{short(newest.symbol)}</span>
        <span className="home-strip-label num">{fill(T.launched, { age: fmtAge(now - newest.launchedAt) })}</span>
      </li>
    ),
    grads && (today.length > 0 || !last ? (
      <li key="grads">
        <span className="home-strip-label">{T.gradToday}</span>
        <span className="home-strip-v num">{today.length === grads.length && today.length >= 5 ? today.length + '+' : today.length}</span>
      </li>
    ) : (
      <li key="grads">
        <span className="home-strip-label">{T.gradLast}</span>
        <Logo srcs={[last.imageUrl ?? undefined]} symbol={last.symbol} size={16} />
        <span className="home-strip-sym">{short(last.symbol)}</span>
        <span className="home-strip-label num">{fill(T.ago, { age: fmtAge(now - (last.graduation.graduatedAt ?? now)) })}</span>
      </li>
    )),
    <li key="eth">
      <Logo srcs={[ETH.logo]} symbol={ETH.symbol} size={16} />
      <span className="home-strip-sym">{ETH.symbol}</span>
      <span className="home-strip-px">{eth && <Tick value={fmtPrice(eth.price)} money={eth.price} />}</span>
      <Change pct={eth?.change24hPct} />
    </li>,
    usd(T.volume, pools.volume1hUsd, 'volume'),
    usd(T.depth, pools.depthUsd, 'depth'),
    <li key="swap">
      <span className="home-strip-label">{T.swap}</span>
      <span className="home-strip-v">{pools.swapUsd !== undefined && <Tick value={fmtUsd(pools.swapUsd)} />}</span>
    </li>,
  ].filter(Boolean)

  return (
    <div className="home-strip" role="region" aria-label={T.label}>
      <span className="home-strip-title">
        <i className="bead" aria-hidden="true" />
        {T.label}
      </span>
      <Marquee ready={late || (!!eth && !!newest && !!grads && block !== undefined)}>{items}</Marquee>
    </div>
  )
}

// Two copies of the list side by side, moved left by one copy's width, forever, at about 30 px/s. The speed is set
// once, when the first numbers are in (every number keeps a fixed width), so the loop never jumps.
function Marquee({ ready, children }: { ready: boolean; children: ReactNode[] }) {
  const track = useRef<HTMLDivElement>(null)
  const [dur, setDur] = useState(0)
  useLayoutEffect(() => {
    const el = track.current
    if (!ready || dur || !el) return
    setDur(el.scrollWidth / 2 / 30)
  }, [ready, dur])
  return (
    <div className="home-marquee" data-tidy-ignore>
      <div className={'home-marquee-track' + (dur ? ' is-on' : '')} ref={track} style={dur ? { animationDuration: dur.toFixed(1) + 's' } : undefined}>
        <ul className="home-strip-list">{children}</ul>
        <ul className="home-strip-list" aria-hidden="true">{children}</ul>
      </div>
    </div>
  )
}
