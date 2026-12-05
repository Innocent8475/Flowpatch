import { getOperation } from '../engine/registry'
import { storage, STORES, type StoreName } from './storage'

interface Backup {
  app: 'flowpatch'
  version: 1
  createdAt: string
  data: Partial<Record<StoreName, Record<string, unknown>[]>>
}

const toBase64 = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(String(reader.result))
  reader.onerror = () => reject(reader.error)
  reader.readAsDataURL(blob)
})

/** Everything stored by the app, as one JSON file. Blobs are written as data URLs. */
export async function createBackup(): Promise<Blob> {
  const data: Backup['data'] = {}
  for (const store of STORES) {
    const records = await storage.all<Record<string, unknown>>(store)
    data[store] = await Promise.all(records.map(async r =>
      r.blob instanceof Blob ? { ...r, blob: await toBase64(r.blob) } : r))
  }
  const backup: Backup = { app: 'flowpatch', version: 1, createdAt: new Date().toISOString(), data }
  return new Blob([JSON.stringify(backup)], { type: 'application/json' })
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** Checks the whole file before writing anything. Records with the same id are overwritten. */
export async function restoreBackup(file: Blob): Promise<number> {
  const bad = () => new Error('This is not a valid Flowpatch backup.')
  let backup: unknown
  try { backup = JSON.parse(await file.text()) } catch { throw bad() }
  if (!isObject(backup) || backup.app !== 'flowpatch' || backup.version !== 1 || !isObject(backup.data)) throw bad()

  const writes: [StoreName, { id: string }][] = []
  for (const store of STORES) {
    const records = backup.data[store] ?? []
    if (!Array.isArray(records)) throw bad()
    for (const r of records) {
      if (!isObject(r) || typeof r.id !== 'string') throw bad()
      if (store === 'workspaces' && typeof r.name !== 'string') throw bad()
      if (store === 'sources' && !Array.isArray(r.columns)) throw bad()
      if (store === 'workflows') {
        if (!Array.isArray(r.steps)) throw bad()
        for (const step of r.steps) getOperation(String((step as Record<string, unknown>).operation))
      }
      let value: Record<string, unknown> = r
      if (store === 'files' || store === 'blobs') {
        // Only inline data is accepted, so restoring never makes a network request.
        if (typeof r.blob !== 'string' || !r.blob.startsWith('data:')) throw bad()
        value = { ...r, blob: await (await fetch(r.blob)).blob() }
      }
      writes.push([store, value as { id: string }])
    }
  }
  for (const [store, value] of writes) await storage.put(store, value)
  return writes.filter(([s]) => s === 'workspaces').length
}
