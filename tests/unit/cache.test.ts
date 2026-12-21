import { describe, expect, it, vi } from 'vitest'
import { TtlCache, type PersistentStore } from '../../core/lib/cache'

function memoryStore(): PersistentStore & { rows: Map<string, { body: string; fetchedAt: number; expiresAt: number }> } {
  const rows = new Map<string, { body: string; fetchedAt: number; expiresAt: number }>()
  return {
    rows,
    read: (k) => rows.get(k),
    write: (k, body, fetchedAt, expiresAt) => rows.set(k, { body, fetchedAt, expiresAt })
  }
}

describe('TtlCache', () => {
  it('serves from memory until the TTL expires', async () => {
    let now = 1000
    const cache = new TtlCache(undefined, 10, () => now)
    const loader = vi.fn().mockResolvedValue('a')
    expect(await cache.get('k', 100, loader)).toBe('a')
    expect(await cache.get('k', 100, loader)).toBe('a')
    expect(loader).toHaveBeenCalledTimes(1)
    now += 101
    await cache.get('k', 100, loader)
    expect(loader).toHaveBeenCalledTimes(2)
  })

  it('shares one in-flight request', async () => {
    const cache = new TtlCache()
    let resolve!: (v: string) => void
    const loader = vi.fn(() => new Promise<string>((r) => (resolve = r)))
    const a = cache.get('k', 100, loader)
    const b = cache.get('k', 100, loader)
    resolve('x')
    expect(await Promise.all([a, b])).toEqual(['x', 'x'])
    expect(loader).toHaveBeenCalledTimes(1)
  })

  it('serves the stale value when a refresh fails', async () => {
    let now = 0
    const cache = new TtlCache(undefined, 10, () => now)
    await cache.get('k', 10, async () => 'old')
    now = 50
    expect(await cache.get('k', 10, async () => Promise.reject(new Error('offline')))).toBe('old')
  })

  it('persists and warms up from the store', async () => {
    const store = memoryStore()
    let now = 0
    const first = new TtlCache(store, 10, () => now)
    await first.get('standings', 1000, async () => ({ a: 1 }), { persist: true })
    expect(store.rows.has('standings')).toBe(true)

    const second = new TtlCache(store, 10, () => now)
    const loader = vi.fn()
    expect(await second.get('standings', 1000, loader, { persist: true })).toEqual({ a: 1 })
    expect(loader).not.toHaveBeenCalled()
  })

  it('evicts the least recently used entries', async () => {
    const cache = new TtlCache(undefined, 2)
    await cache.get('a', 1000, async () => 1)
    await cache.get('b', 1000, async () => 2)
    await cache.get('c', 1000, async () => 3)
    expect(cache.ageOf('a')).toBeNull()
    expect(cache.ageOf('c')).not.toBeNull()
  })

  it('reads a persisted entry from an asynchronous store (IndexedDB)', async () => {
    const rows = new Map([['k', { body: '"stored"', fetchedAt: 0, expiresAt: Date.now() + 60_000 }]])
    const cache = new TtlCache({ read: async (k) => rows.get(k), write: () => undefined })
    const loader = vi.fn().mockResolvedValue('fresh')
    expect(await cache.get('k', 100, loader, { persist: true })).toBe('stored')
    expect(await cache.peek('k', { persist: true })).toBe('stored')
    expect(loader).not.toHaveBeenCalled()
  })
})
