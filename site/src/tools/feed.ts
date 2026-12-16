import { useMemo, useSyncExternalStore } from 'react'
import type { ToolEvent } from '../contracts.ts'

// The feed: events from every running tool, de-duplicated by id, newest first, capped at 300.
// Backfilled events (launches, graduations, big swaps, recent swaps) keep their real times.
export interface FeedOptions {
  limit?: number
  slugs?: readonly string[] // filter; empty = all
}

const CAP = 300
const byId = new Map<string, ToolEvent>()
let list: ToolEvent[] = []
let queued = false
const listeners = new Set<() => void>()

// When this page started listening (ms), for "Live in this browser since {time} UTC".
export const feedSince: number = Date.now()

// Add or update one event (same id with new text or value replaces it). Rebuilt once per tick.
export function pushEvent(e: ToolEvent) {
  const old = byId.get(e.id)
  if (old && old.text === e.text && old.value === e.value) return
  byId.set(e.id, e)
  if (queued) return
  queued = true
  queueMicrotask(() => {
    queued = false
    list = [...byId.values()].sort((a, b) => b.at - a.at).slice(0, CAP)
    if (byId.size > CAP) {
      const keep = new Set(list.map((x) => x.id))
      for (const id of byId.keys()) if (!keep.has(id)) byId.delete(id)
    }
    for (const fn of listeners) fn()
  })
}

function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}
const read = () => list

export function useFeed(opts: FeedOptions = {}): ToolEvent[] {
  const all = useSyncExternalStore(subscribe, read, read)
  const { limit = CAP } = opts
  const slugs = opts.slugs?.join(',') ?? ''
  return useMemo(() => {
    const only = slugs ? new Set(slugs.split(',')) : undefined
    return (only ? all.filter((e) => only.has(e.slug)) : all).slice(0, limit)
  }, [all, limit, slugs])
}
