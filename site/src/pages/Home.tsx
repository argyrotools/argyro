import { lazy, Suspense } from 'react'
import HomeScreen from '../home/Home.tsx'

// The home lives in src/home/: one screen, four chapters, its own frame.
// Dev only (dropped from the production build): ?swsheet shows the swarm's look sheet instead.
const Sheet = import.meta.env.DEV ? lazy(() => import('../swarm/sheet.tsx')) : null

export default function Home() {
  if (Sheet && new URLSearchParams(location.search).has('swsheet')) {
    return (
      <Suspense>
        <Sheet />
      </Suspense>
    )
  }
  return <HomeScreen />
}
