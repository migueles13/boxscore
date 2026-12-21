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

/** One value, or undefined. */
export async function idbGet<T>(store: StoreName, key: string): Promise<T | undefined> {
  const db = await open()
  if (!db) return undefined
  try {
    return (await done(db.transaction(store, 'readonly').objectStore(store).get(key))) as T | undefined
  } catch {
    return undefined
  }
}

/** Expired rows, found with a cursor (values are not copied out). */
export async function idbDeleteWhere<T>(store: StoreName, drop: (value: T) => boolean): Promise<void> {
  const db = await open()
  if (!db) return
  try {
    const os = db.transaction(store, 'readwrite').objectStore(store)
    await new Promise<void>((resolve, reject) => {
      const req = os.openCursor()
      req.onsuccess = () => {
        const cur = req.result
        if (!cur) return resolve()
        if (drop(cur.value as T)) cur.delete()
        cur.continue()
      }
      req.onerror = () => reject(req.error)
    })
  } catch {
    // ignore
  }
}

/** Many values in one transaction. */
export async function idbPutMany(store: StoreName, entries: [string, unknown][]): Promise<void> {
  const db = await open()
  if (!db || !entries.length) return
  try {
    const tx = db.transaction(store, 'readwrite')
    const os = tx.objectStore(store)
    for (const [k, v] of entries) os.put(v, k)
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error)
    })
  } catch {
    // full or refused: the memory copy still serves this visit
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
