import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App.tsx'
import ErrorBoundary from './ErrorBoundary.tsx'
import './styles/fonts.css'
import './styles/tokens.css'
import './styles/base.css'
import './scroll.ts'

// A tab opened before the last deploy asks for chunk files that deploy may have dropped (Pages answers with
// index.html, which a script import refuses), so its pages and tools fail to open. Load the page again: the fresh
// copy names the current files. At most once a minute, so a real outage cannot loop.
window.addEventListener('vite:preloadError', () => {
  const last = Number(sessionStorage.getItem('argyro:stale-reload')) || 0
  if (Date.now() - last < 60_000) return
  sessionStorage.setItem('argyro:stale-reload', String(Date.now()))
  location.reload()
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </ErrorBoundary>
  </StrictMode>,
)
