import { lazy, Suspense, useEffect, useRef } from 'react'
import { Navigate, Outlet, Route, Routes, useLocation, useNavigationType } from 'react-router-dom'
import Home from './pages/Home.tsx'
import { lenis } from './scroll.ts'
import Footer from './sections/Footer.tsx'
import Nav from './sections/Nav.tsx'

// Routes.
//   /          the home: one screen, four chapters; it draws its own frame (no global nav or footer)
//   /tools     the shelf and the feed preview            (explore page, lazy)
//   /how       build trace, data kit, source, FAQ        (explore page, lazy)
//   /token     $ARGYRO and the soon board                (explore page, lazy)
//   /t/:slug   one tool, full view                       (lazy)
//   /feed      the live feed                             (lazy)
//   anything else: the not-found page, the explore head over live plates (lazy)
const PAGES = {
  tools: () => import('./pages/ToolsPage.tsx'),
  how: () => import('./pages/HowPage.tsx'),
  token: () => import('./pages/TokenPage.tsx'),
  tool: () => import('./pages/ToolPage.tsx'),
  feed: () => import('./pages/FeedPage.tsx'),
}
const ToolsPage = lazy(PAGES.tools)
const HowPage = lazy(PAGES.how)
const TokenPage = lazy(PAGES.token)
const ToolPage = lazy(PAGES.tool)
const FeedPage = lazy(PAGES.feed)
const MissingPage = lazy(() => import('./pages/MissingPage.tsx'))

// One Suspense above every route. A page change is a transition, so the page on screen stays until the next one's
// code is in and the two swap in one frame; a boundary inside the layout would mount with the layout and show its
// empty fallback first. The pages' code is fetched 4 s after load (after the opening), so a swap is near instant.
export default function App() {
  useEffect(() => {
    const id = window.setTimeout(() => Object.values(PAGES).forEach((load) => void load()), 4000)
    return () => clearTimeout(id)
  }, [])
  return (
    <>
      <ScrollManager />
      <Suspense fallback={<><Nav /><main style={{ minHeight: '100svh' }} /></>}>
        <Routes>
          <Route index element={<HomeRoute />} />
          <Route element={<Layout />}>
            <Route path="tools" element={<ToolsPage />} />
            <Route path="how" element={<HowPage />} />
            <Route path="token" element={<TokenPage />} />
            <Route path="t/:slug" element={<ToolPage />} />
            <Route path="feed" element={<FeedPage />} />
            <Route path="*" element={<MissingPage />} />
          </Route>
        </Routes>
      </Suspense>
    </>
  )
}

// The old landing's anchors now live on the explore pages; links to them (and shared ones) land there.
// The home's own hashes (#ask #tools #source #token) are left to the home.
const MOVED: Record<string, string> = {
  shelf: '/tools',
  feed: '/tools#feed',
  how: '/how',
  data: '/how#data',
  soon: '/token#soon',
  faq: '/how#faq',
}

function HomeRoute() {
  const { hash } = useLocation()
  const to = MOVED[decodeURIComponent(hash.slice(1))]
  return to ? <Navigate to={to} replace /> : <Home />
}

// Every page but the home: nav, the page, footer. The layout waits with the page (the Suspense above the routes), so
// the footer never flashes under the nav while a lazy page loads.
function Layout() {
  return (
    <>
      <Nav />
      <Outlet />
      <Footer />
    </>
  )
}

// A new page opens at its top, or jumps to its #hash; a link to another #hash on the same page glides there (a fresh
// load or back/forward is a POP and jumps, which also keeps StrictMode's second effect run from gliding). Lenis keeps
// the section's scroll-margin-top (the nav height) clear by itself, but clamps to the page height it last measured
// (debounced), so measure first. A lazy page's target may not exist yet, so look for it for a moment; after a jump,
// sections above it still grow as their data lands, so hold it under the nav until the reader moves (or 4 s pass).
// `force`: Lenis may be stopped by the phone menu or the home when the route changes.
// Braces around every effect body: Chrome's scroll methods return a Promise, which React would take as a cleanup.
function ScrollManager() {
  const { pathname, hash } = useLocation()
  const navType = useNavigationType()
  const last = useRef<string>(null)
  useEffect(() => {
    const glide = navType !== 'POP' && last.current === pathname
    last.current = pathname
    if (!hash || pathname === '/') {
      lenis.scrollTo(0, { immediate: true, force: true })
      return
    }
    const id = decodeURIComponent(hash.slice(1))
    const until = performance.now() + 4000
    const done = new AbortController()
    let frame = 0
    let hold: ResizeObserver | undefined
    const stop = () => {
      cancelAnimationFrame(frame)
      hold?.disconnect()
      done.abort()
    }
    const go = (el: HTMLElement, immediate: boolean) => {
      lenis.resize()
      lenis.scrollTo(el, { immediate, force: true })
    }
    const seek = () => {
      const el = document.getElementById(id)
      if (!el) {
        if (performance.now() < until) frame = requestAnimationFrame(seek)
        return
      }
      go(el, !glide)
      if (glide) return
      hold = new ResizeObserver(() => {
        if (performance.now() < until) go(el, true)
        else stop()
      })
      hold.observe(document.body)
      for (const type of ['wheel', 'touchstart', 'keydown', 'pointerdown']) {
        addEventListener(type, stop, { passive: true, signal: done.signal })
      }
    }
    frame = requestAnimationFrame(seek)
    return stop
  }, [pathname, hash, navType])
  return null
}
