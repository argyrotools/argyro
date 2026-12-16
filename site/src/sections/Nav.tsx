import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { NAV } from '../content/copy.ts'
import { useSourceHealth } from '../data/health.ts'
import { EX_NAV } from '../explore/copy.ts'
import { lenis } from '../scroll.ts'
import { Logo } from '../ui/Logo.tsx'
import { dirOf, fmtPct, fmtPrice } from '../ui/format.ts'
import { Tick } from './bits.tsx'
import './sections.css'

// Sticky nav on every page but the home: the mark and name, the four explore links (the current one marked), the
// live ETH mark price and "Ask for a tool". Under 1024 px the links move into a solid sheet behind a Menu button;
// focus stays inside it while it is open.
export default function Nav() {
  const [open, setOpen] = useState(false)
  const { pathname, hash } = useLocation()
  const menuBtn = useRef<HTMLButtonElement>(null)
  const sheet = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setOpen(false)
  }, [pathname, hash])

  useEffect(() => {
    if (!open) return
    const btn = menuBtn.current!
    const items = () => [btn, ...sheet.current!.querySelectorAll<HTMLElement>('a[href], button')]
    items()[1]?.focus()
    lenis.stop()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
        btn.focus()
        return
      }
      if (e.key !== 'Tab') return
      const list = items()
      const i = list.indexOf(document.activeElement as HTMLElement)
      e.preventDefault()
      list[e.shiftKey ? (i <= 0 ? list.length - 1 : i - 1) : (i + 1) % list.length].focus()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      lenis.start()
    }
  }, [open])

  // A link to the page (and hash) already shown does not change the location, so glide there by hand: to the top,
  // or to the section (Lenis keeps its scroll-margin-top, the nav height, clear on its own).
  const again = (e: MouseEvent, href: string) => {
    const [path, id] = href.split('#')
    if (path !== pathname || (id ? '#' + id : '') !== hash) return
    const el = id ? document.getElementById(id) : null
    if (id && !el) return
    e.preventDefault()
    setOpen(false)
    lenis.scrollTo(el ?? 0, { force: true })
  }

  const links = EX_NAV.links.map((l) => (
    <NavLink key={l.href} to={l.href} onClick={(e) => again(e, l.href)}>{l.label}</NavLink>
  ))

  return (
    <header className="sec-nav">
      <div className="container sec-nav-bar">
        <Link to="/" className="sec-nav-brand">
          <img src="/brand/mark.svg" width={22} height={22} alt="" />
          <span>{NAV.home}</span>
        </Link>
        <nav className="sec-nav-links" aria-label={EX_NAV.label}>{links}</nav>
        <div className="sec-nav-end">
          <EthChip />
          <Link to={EX_NAV.cta.href} className="btn btn-secondary sec-nav-cta">{EX_NAV.cta.label}</Link>
          <button ref={menuBtn} type="button" className="btn btn-secondary sec-nav-menu" aria-expanded={open}
            aria-controls="sec-menu" onClick={() => setOpen(!open)}>
            {open ? NAV.close : NAV.menu}
          </button>
        </div>
      </div>
      {open && (
        <div ref={sheet} id="sec-menu" className="sec-menu" role="dialog" aria-modal="true" aria-label={NAV.menu}>
          <div className="container sec-menu-body">
            <nav className="sec-menu-links" aria-label={EX_NAV.label}>{links}</nav>
            <EthChip full />
            <Link to={EX_NAV.cta.href} className="btn btn-secondary btn-lg">{EX_NAV.cta.label}</Link>
          </div>
        </div>
      )}
    </header>
  )
}

// ETH's price (Robinhood Chain runs on ETH) in the chain's own pools, with its 24 h change. Before the first price it
// shows the coin only, never a zero or a dash.
function EthChip({ full = false }: { full?: boolean }) {
  const eth = useSourceHealth().pools.eth
  return (
    <span className={'sec-eth' + (full ? ' sec-eth-full' : '')} role="group" aria-label={NAV.eth.aria}>
      <Logo srcs={['/logos/coins/ETH.webp']} symbol={NAV.eth.symbol} size={16} />
      <span className="sec-eth-sym">{NAV.eth.symbol}</span>
      <span className="sec-eth-px">{eth && <Tick value={fmtPrice(eth.price)} money={eth.price} />}</span>
      <span className="sec-eth-ch">
        {eth && <span className={'num ' + dirOf(eth.change24hPct)}>{fmtPct(eth.change24hPct, 2, true)}</span>}
      </span>
    </span>
  )
}
