// Short-lived in-memory cache shared by the data clients.
// Callers asking for one key while its load runs share that request; the value is then served until ttlMs has passed
// since it arrived. A failed load is dropped at once, so the next call tries again.
type Entry = { value: Promise<unknown>; at: number }

const store = new Map<string, Entry>()
const MAX_KEYS = 300 // oldest-first eviction, no LRU: plenty for one page of live widgets

export function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const hit = store.get(key)
  if (hit && Date.now() - hit.at < ttlMs) return hit.value as Promise<T>
  const entry: Entry = { value: load(), at: Infinity } // Infinity: still loading, always shared
  store.delete(key) // re-insert so the Map stays oldest-first
  store.set(key, entry)
  if (store.size > MAX_KEYS) store.delete(store.keys().next().value!)
  entry.value.then(
    () => { entry.at = Date.now() },
    () => { if (store.get(key) === entry) store.delete(key) },
  )
  return entry.value as Promise<T>
}
