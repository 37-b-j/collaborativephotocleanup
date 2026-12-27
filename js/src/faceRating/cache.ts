// Per-photo rating cache in IndexedDB. Every IndexedDB problem is ignored:
// the app then simply works without cache.
import type { FaceMeasure } from './score'

/** Increase when the measurement changes, old entries become invalid. */
// 2: wholeSharp is also measured for photos with faces.
export const MEASURE_VERSION = 2

const DB_NAME = 'photocleanup-ratings'
const STORE = 'ratings'

export type FaceBox = [number, number, number, number]

export interface Measurement {
  faces: FaceMeasure[]
  wholeSharp: number
}

interface Entry extends Measurement {
  fileId: number
  version: number
  size: number
  boxes: string
}

let dbPromise: Promise<IDBDatabase | null> | null = null

function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise
  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') { resolve(null); return }
      const req = indexedDB.open(DB_NAME, 1)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'fileId' })
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
      req.onblocked = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
  return dbPromise
}

/** Identifier of the face boxes, used to detect changes. */
export function boxesKey(boxes: FaceBox[] | null | undefined): string {
  return JSON.stringify(Array.isArray(boxes) ? boxes : [])
}

function request<T>(run: (store: IDBObjectStore) => IDBRequest<T>, mode: IDBTransactionMode): Promise<T | null> {
  return openDb().then((db) => new Promise<T | null>((resolve) => {
    if (!db) { resolve(null); return }
    try {
      const req = run(db.transaction(STORE, mode).objectStore(STORE))
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })).catch(() => null)
}

/** Cached measurement, or null if missing or no longer valid. */
export async function getCached(fileId: number, size: number, boxes: FaceBox[]): Promise<Measurement | null> {
  const entry = await request<Entry | undefined>((s) => s.get(fileId) as IDBRequest<Entry | undefined>, 'readonly')
  if (!entry) return null
  if (entry.version !== MEASURE_VERSION || entry.size !== size || entry.boxes !== boxesKey(boxes)) return null
  if (!Array.isArray(entry.faces)) return null
  return { faces: entry.faces, wholeSharp: entry.wholeSharp || 0 }
}

export async function putCached(fileId: number, size: number, boxes: FaceBox[], m: Measurement): Promise<void> {
  const entry: Entry = {
    fileId,
    version: MEASURE_VERSION,
    size,
    boxes: boxesKey(boxes),
    faces: m.faces,
    wholeSharp: m.wholeSharp,
  }
  await request((s) => s.put(entry), 'readwrite')
}

/** Remove all cached ratings. */
export async function clearCache(): Promise<void> {
  await request((s) => s.clear(), 'readwrite')
}
