/**
 * The persistent half of `TtlCache` in the browser: entries marked `persist` (seasons,
 * history, awards, past games...) are kept in IndexedDB, so a second visit starts warm.
 * Rows are read one at a time when a request needs them (the site does not wait for the
 * whole store at start-up); rows expired for more than 30 days are dropped in the background.
 */
import type { PersistentRow, PersistentStore } from '@core/lib/cache'
import { idbDeleteWhere, idbGet, idbPut } from './idb'

const KEEP_EXPIRED_MS = 30 * 24 * 60 * 60 * 1000

export function openCacheStore(now = Date.now()): PersistentStore {
  // Rows written during this visit: a later read must not race the IndexedDB write.
  const written = new Map<string, PersistentRow>()
  const prune = () => void idbDeleteWhere<PersistentRow>('cache', (row) => row.expiresAt + KEEP_EXPIRED_MS < now)
  if (typeof requestIdleCallback === 'function') requestIdleCallback(prune, { timeout: 10_000 })
  else setTimeout(prune, 5_000)
  return {
    read: (key) => written.get(key) ?? idbGet<PersistentRow>('cache', key),
    write: (key, body, fetchedAt, expiresAt) => {
      const row = { body, fetchedAt, expiresAt }
      written.set(key, row)
      void idbPut('cache', key, row)
    }
  }
}
