import { openDB, type IDBPDatabase } from 'idb'

export const STORES = [
  'workspaces', 'sources', 'tables', 'files', 'workflows', 'runs', 'results', 'exports', 'blobs', 'activity',
] as const
export type StoreName = (typeof STORES)[number]

/** The rest of the app only sees this, so IndexedDB can be swapped out later. */
export interface StorageAdapter {
  all<T>(store: StoreName): Promise<T[]>
  get<T>(store: StoreName, id: string): Promise<T | undefined>
  put(store: StoreName, value: { id: string }): Promise<void>
  remove(store: StoreName, id: string): Promise<void>
  clear(): Promise<void>
}

let db: Promise<IDBPDatabase> | undefined
function open(): Promise<IDBPDatabase> {
  return (db ??= openDB('flowpatch', 1, {
    upgrade(d) {
      for (const name of STORES) d.createObjectStore(name, { keyPath: 'id' })
    },
    // Phones can drop the connection while the app is in the background; reconnect next time.
    terminated() { db = undefined },
    blocking(_old, _new, event) {
      ;(event.target as IDBDatabase).close()
      db = undefined
    },
  }).catch(e => {
    db = undefined
    throw e
  }))
}

export const storage: StorageAdapter = {
  async all<T>(store: StoreName) { return (await (await open()).getAll(store)) as T[] },
  async get<T>(store: StoreName, id: string) { return (await (await open()).get(store, id)) as T | undefined },
  async put(store, value) { await (await open()).put(store, value) },
  async remove(store, id) { await (await open()).delete(store, id) },
  async clear() {
    const d = await open()
    for (const name of STORES) await d.clear(name)
  },
}
