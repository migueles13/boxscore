/**
 * The persistent half of `TtlCache` in the browser: entries marked `persist` (seasons,
 * history, awards, past games...) are kept in IndexedDB, so a second visit starts warm.
 * The cache reads synchronously, so every entry is loaded into memory at start-up;
 * entries expired for more than 30 days are dropped then.
 */
import type { PersistentStore } from '@core/lib/cache'
import { idbDelete, idbEntries, idbPut } from './idb'

interface Row {
  body: string
  fetchedAt: number
  expiresAt: number
}

const KEEP_EXPIRED_MS = 30 * 24 * 60 * 60 * 1000

export async function openCacheStore(now = Date.now()): Promise<PersistentStore> {
  const rows = new Map<string, Row>()
  const old: string[] = []
  for (const [key, row] of await idbEntries<Row>('cache')) {
    if (row.expiresAt + KEEP_EXPIRED_MS < now) old.push(key)
    else rows.set(key, row)
  }
  void idbDelete('cache', old)
  return {
    read: (key) => rows.get(key),
    write: (key, body, fetchedAt, expiresAt) => {
      const row = { body, fetchedAt, expiresAt }
      rows.set(key, row)
      void idbPut('cache', key, row)
    }
  }
}
