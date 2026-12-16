import type { BuildStage, DataKit, Reading, ToolContext, ToolDef, ToolEvent } from '../../contracts.ts'
import { HttpError } from '../../data/launchpad.ts'

// The runtime inside a built tool's sandbox worker (public/sandbox.html starts it). The worker has no network, no
// DOM and no wallet: the tool's kit is a stub that asks the parent page's data kit over a MessagePort, and every
// reading, event and log line goes back the same way. The server bundles this file with the tool into one script.

type FromPage =
  | { t: 'start'; input?: string; visible: boolean }
  | { t: 'stop' }
  | { t: 'vis'; visible: boolean }
  | { t: 'res'; id: number; ok: boolean; data?: unknown; error?: { message: string; status?: number } }

// Belt and braces: the sandbox's CSP already blocks these; a tool that reaches them anyway gets nothing.
function lockDown() {
  for (const name of ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'importScripts', 'Worker', 'SharedWorker', 'indexedDB', 'caches']) {
    for (let o: object | null = globalThis; o; o = Object.getPrototypeOf(o)) {
      if (!Object.prototype.hasOwnProperty.call(o, name)) continue
      try {
        Object.defineProperty(o, name, { value: undefined, configurable: false, writable: false })
      } catch {
        // not own or not configurable here: the CSP still holds
      }
    }
  }
}

export function startWorker(tool: ToolDef) {
  const vis = new Set<() => void>()
  const doc = {
    visibilityState: 'visible' as DocumentVisibilityState,
    addEventListener: (_: string, fn: () => void) => vis.add(fn),
    removeEventListener: (_: string, fn: () => void) => vis.delete(fn),
  }
  Object.assign(globalThis, { document: doc }) // lib.ts poll() waits while the page is hidden
  lockDown()

  globalThis.onmessage = (e: MessageEvent) => {
    if (e.data?.type !== 'argyro:port' || !e.ports[0]) return
    globalThis.onmessage = null
    attach(e.ports[0])
  }

  function attach(port: MessagePort) {
    const ctrl = new AbortController()
    const waiting = new Map<number, { ok: (v: unknown) => void; fail: (e: Error) => void }>()
    let next = 0
    let stop: (() => void) | undefined
    const send = (m: unknown) => {
      try {
        port.postMessage(m)
      } catch {
        // a reading that cannot be cloned (a function in it) is dropped
      }
    }

    const call = <T,>(kind: 'rpc' | 'get' | 'pool', args: unknown[]) =>
      new Promise<T>((ok, fail) => {
        const id = ++next
        waiting.set(id, { ok: ok as (v: unknown) => void, fail })
        send({ t: 'call', id, kind, args })
      })

    const kit = {
      robinhood: { rpc: (method: string, params?: unknown[], ttlMs?: number) => call('rpc', [method, params, ttlMs]) },
      launches: { get: (path: string, ttlMs?: number) => call('get', [path, ttlMs]) },
      pools: { get: (path: string, ttlMs?: number) => call('pool', [path, ttlMs]) },
    } as unknown as DataKit

    port.onmessage = (e: MessageEvent<FromPage>) => {
      const m = e.data
      if (m.t === 'res') {
        const w = waiting.get(m.id)
        waiting.delete(m.id)
        if (!w) return
        if (m.ok) w.ok(m.data)
        else w.fail(m.error?.status ? new HttpError(m.error.message, m.error.status) : new Error(m.error?.message ?? 'failed'))
      } else if (m.t === 'vis') {
        doc.visibilityState = m.visible ? 'visible' : 'hidden'
        vis.forEach((fn) => fn())
      } else if (m.t === 'start' && !stop) {
        doc.visibilityState = m.visible ? 'visible' : 'hidden'
        const ctx: ToolContext = {
          kit,
          input: m.input,
          signal: ctrl.signal,
          emit: (event: Omit<ToolEvent, 'slug'>) => send({ t: 'emit', event }),
          log: (stage: BuildStage, text: string, ms?: number) => send({ t: 'log', stage, text, ms }),
        }
        try {
          stop = tool.run(ctx, (reading: Reading) => send({ t: 'set', reading }))
        } catch (err) {
          send({ t: 'error', message: (err as Error).message })
        }
      } else if (m.t === 'stop') {
        ctrl.abort()
        try {
          stop?.()
        } catch {
          // the page is tearing the sandbox down anyway
        }
        port.close()
      }
    }
  }
}
