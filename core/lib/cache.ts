/**
 * TTL cache for source responses. Memory first (LRU-bounded); entries marked
 * `persist` are also written to SQLite so the next launch starts warm and the app
 * can show stale data when offline. On a failed refresh the stale value is served.
 */
import { createLogger } from './log'

const log = createLogger('cache')

export interface PersistentRow {
  body: string
  fetchedAt: number
  expiresAt: number
}

/** Reads may be asynchronous (IndexedDB is read one key at a time, when a request needs it). */
export interface PersistentStore {
  read(key: string): PersistentRow | undefined | Promise<PersistentRow | undefined>
  write(key: string, body: string, fetchedAt: number, expiresAt: number): void
}

interface Entry {
  value: unknown
  fetchedAt: number
  expiresAt: number
}

export interface CacheOptions {
  persist?: boolean
}

export class TtlCache {
  private readonly mem = new Map<string, Entry>()
  private readonly inflight = new Map<string, Promise<unknown>>()

  constructor(
    private readonly store?: PersistentStore,
    private readonly maxEntries = 400,
    private readonly now: () => number = Date.now
  ) {}

  /**
   * @param ttl  lifetime in ms, or a function of the loaded value (e.g. longer for a finished game)
   */
  async get<T>(key: string, ttl: number | ((value: T) => number), loader: () => Promise<T>, options: CacheOptions = {}): Promise<T> {
    const now = this.now()
    let entry = this.mem.get(key)

    if (!entry && options.persist && this.store) {
      const row = await Promise.resolve(this.store.read(key)).catch(() => undefined)
      // Another request may have filled the key while the store was being read.
      entry = this.mem.get(key)
      if (!entry && row) {
        try {
          entry = { value: JSON.parse(row.body), fetchedAt: row.fetchedAt, expiresAt: row.expiresAt }
          this.remember(key, entry)
        } catch {
          entry = undefined
        }
      }
    }

    if (entry && entry.expiresAt > now) return entry.value as T

    const pending = this.inflight.get(key)
    if (pending) return pending as Promise<T>

    const stale = entry
    const p = (async () => {
      try {
        const value = await loader()
        const fetchedAt = this.now()
        const ttlMs = typeof ttl === 'function' ? ttl(value) : ttl
        const fresh: Entry = { value, fetchedAt, expiresAt: fetchedAt + ttlMs }
        this.remember(key, fresh)
        if (options.persist && this.store) {
          try {
            this.store.write(key, JSON.stringify(value), fetchedAt, fresh.expiresAt)
          } catch (err) {
            log.warn('persist failed', key, err)
          }
        }
        return value
      } catch (err) {
        if (stale) {
          log.warn(`serving stale value for ${key}:`, err instanceof Error ? err.message : err)
          return stale.value as T
        }
        throw err
      }
    })()

    this.inflight.set(key, p)
    try {
      return await p
    } finally {
      this.inflight.delete(key)
    }
  }

  /** Stores a value that came with another request (KBO: the months walked past on the way to another one). */
  set<T>(key: string, value: T, ttl: number, options: CacheOptions = {}): void {
    const fetchedAt = this.now()
    const entry: Entry = { value, fetchedAt, expiresAt: fetchedAt + ttl }
    this.remember(key, entry)
    if (options.persist && this.store) {
      try {
        this.store.write(key, JSON.stringify(value), fetchedAt, entry.expiresAt)
      } catch (err) {
        log.warn('persist failed', key, err)
      }
    }
  }

  /** A cached value, fresh or stale, without loading anything (undefined when there is none). */
  async peek<T>(key: string, options: CacheOptions = {}): Promise<T | undefined> {
    const e = this.mem.get(key)
    if (e) return e.value as T
    if (!options.persist || !this.store) return undefined
    const row = await Promise.resolve(this.store.read(key)).catch(() => undefined)
    if (!row) return undefined
    try {
      const value = JSON.parse(row.body) as T
      this.remember(key, { value, fetchedAt: row.fetchedAt, expiresAt: row.expiresAt })
      return value
    } catch {
      return undefined
    }
  }

  /** Age in ms of a cached entry, if any. */
  ageOf(key: string): number | null {
    const e = this.mem.get(key)
    return e ? this.now() - e.fetchedAt : null
  }

  clear(): void {
    this.mem.clear()
  }

  private remember(key: string, entry: Entry): void {
    this.mem.delete(key)
    this.mem.set(key, entry)
    while (this.mem.size > this.maxEntries) {
      const oldest = this.mem.keys().next().value
      if (oldest === undefined) break
      this.mem.delete(oldest)
    }
  }
}
