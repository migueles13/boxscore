/**
 * A tiny promise wrapper over IndexedDB: one database, a few key-value stores.
 * Every call fails soft (private windows and old browsers may refuse IndexedDB).
 */
const DB_NAME = 'boxscore'
const VERSION = 1
export const STORES = ['cache', 'players'] as const
export type StoreName = (typeof STORES)[number]

let dbp: Promise<IDBDatabase | null> | null = null

function open(): Promise<IDBDatabase | null> {
  if (dbp) return dbp
  dbp = new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') return resolve(null)
    const req = indexedDB.open(DB_NAME, VERSION)
    req.onupgradeneeded = () => {
      for (const s of STORES) if (!req.result.objectStoreNames.contains(s)) req.result.createObjectStore(s)
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => resolve(null)
    req.onblocked = () => resolve(null)
  })
  return dbp
}

function done<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

/** Every [key, value] of a store. */
export async function idbEntries<T>(store: StoreName): Promise<[string, T][]> {
  const db = await open()
  if (!db) return []
  try {
    const os = db.transaction(store, 'readonly').objectStore(store)
    const [keys, values] = await Promise.all([done(os.getAllKeys()), done(os.getAll())])
    return keys.map((k, i) => [String(k), values[i] as T])
  } catch {
    return []
  }
}

export async function idbPut(store: StoreName, key: string, value: unknown): Promise<void> {
  const db = await open()
  if (!db) return
  try {
    await done(db.transaction(store, 'readwrite').objectStore(store).put(value, key))
  } catch {
    // full or refused: the memory copy still serves this visit
  }
}

export async function idbDelete(store: StoreName, keys: string[]): Promise<void> {
  const db = await open()
  if (!db || !keys.length) return
  try {
    const os = db.transaction(store, 'readwrite').objectStore(store)
    await Promise.all(keys.map((k) => done(os.delete(k))))
  } catch {
    // ignore
  }
}
