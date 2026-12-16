import { Component, type ReactNode } from 'react'

// Root error boundary: a render crash shows a short note and a reload button instead of a blank page.
// React logs the error itself (console.error), so the QA scripts still see it.
export default class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="note" role="alert">
        <p>Something broke on this page.</p>
        <button type="button" onClick={() => location.reload()}>
          Reload
        </button>
      </main>
    )
  }
}
