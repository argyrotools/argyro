import { useSyncExternalStore } from 'react'
import type { ToolDef, ToolMeta } from '../contracts.ts'
// Bundled, not lazy (4 KB): a lazy chunk is gone once a deploy replaces it, and a tab opened before that deploy then
// saw every finished build as "did not build" (18 Dec, the night of the launch).
import { sandboxedTool } from './sandbox.ts'

// Tools built from someone's sentence. The build server keeps them (builder/server.mjs); a page loads one when
// its /t/<slug> opens or its build finishes, and runs it in the sandbox like a shelf tool.

export const BUILD_API: string = import.meta.env?.VITE_BUILD_API ?? 'http://127.0.0.1:5300'

export type BuiltMeta = ToolMeta & { built?: { sentence: string; at: number; ms: number; tries: number } }

const tools = new Map<string, ToolDef & BuiltMeta>()
const sources = new Map<string, string>()
const pending = new Map<string, Promise<ToolDef | undefined>>()
const listeners = new Set<() => void>()
let version = 0

export const builtTool = (slug: string) => tools.get(slug)
export const builtSource = (slug: string) => sources.get(slug)

export function loadBuilt(slug: string): Promise<ToolDef | undefined> {
  if (tools.has(slug)) return Promise.resolve(tools.get(slug))
  if (!/^[a-z0-9-]{1,64}$/.test(slug)) return Promise.resolve(undefined)
  let p = pending.get(slug)
  if (!p) {
    p = fetch(`${BUILD_API}/api/tools/${slug}`)
      .then((r) => (r.ok ? r.json() : undefined))
      .then((t: { meta?: BuiltMeta; source?: string; bundle?: string } | undefined) => {
        if (t?.meta?.slug !== slug || typeof t.bundle !== 'string') return undefined
        const def = sandboxedTool(t.meta, t.bundle) as ToolDef & BuiltMeta
        tools.set(slug, def)
        sources.set(slug, t.source ?? '')
        version++
        listeners.forEach((f) => f())
        return def
      })
      .catch(() => undefined)
      .finally(() => pending.delete(slug))
    pending.set(slug, p)
  }
  return p
}

// Re-renders the caller when a built tool arrives.
export function useBuiltVersion(): number {
  return useSyncExternalStore(
    (f) => {
      listeners.add(f)
      return () => listeners.delete(f)
    },
    () => version,
  )
}
