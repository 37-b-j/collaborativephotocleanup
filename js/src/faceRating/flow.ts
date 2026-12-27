// Flow of the cleanup view: queue, counters, vote merge and undo (pure functions).
import type { Votes, Stars } from './series'

export const CHUNK_SIZE = 200

export interface FlowSeries { id: number; images: Array<{ fileId: number }> }
export type QueueItem = { kind: 'series'; id: number } | { kind: 'single'; fileId: number }

function isOpen(v: number | undefined, round: 1 | 2): boolean {
  return round === 1 ? v === undefined : v === -1
}

/**
 * Round 1: series with a photo without vote, then single photos without vote.
 * Round 2: series and single photos that were skipped (-1).
 */
export function buildQueue(series: FlowSeries[], singles: number[], votes: Votes, round: 1 | 2): QueueItem[] {
  const out: QueueItem[] = []
  for (const s of series) {
    if (s.images.some((img) => isOpen(votes[img.fileId], round))) out.push({ kind: 'series', id: s.id })
  }
  for (const id of singles) {
    if (isOpen(votes[id], round)) out.push({ kind: 'single', fileId: id })
  }
  return out
}

/** "Serie 3 / 41" or "Foto 5 / 120" for the item at index (counts only items of the same kind). */
export function counterText(queue: QueueItem[], index: number): string {
  const item = queue[index]
  if (!item) return ''
  let pos = 0
  let total = 0
  queue.forEach((q, i) => {
    if (q.kind !== item.kind) return
    total++
    if (i <= index) pos++
  })
  return (item.kind === 'series' ? 'Serie ' : 'Foto ') + pos + ' / ' + total
}

/** Server wins: local 0/1 without server vote are dropped, local -1 stays if the server has none. */
export function mergeVotes(local: Votes, server: Array<{ fileId: number; vote: number }> | null): Votes {
  if (!server) return { ...local }
  const out: Votes = {}
  for (const [k, v] of Object.entries(local)) {
    if (v === -1) out[Number(k)] = -1
  }
  for (const s of server) {
    const v = Number(s.vote)
    if (v === 0 || v === 1) out[Number(s.fileId)] = v
  }
  return out
}

export function chunks<T>(list: T[], size: number = CHUNK_SIZE): T[][] {
  const out: T[][] = []
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size))
  return out
}

/** Star = keep, no star = delete. */
export function splitStars(fileIds: number[], stars: Stars): { keep: number[]; del: number[] } {
  const keep: number[] = []
  const del: number[] = []
  for (const id of fileIds) (stars[id] ? keep : del).push(id)
  return { keep, del }
}

/** Previous votes of the given photos (undefined = no vote). */
export function snapshotVotes(fileIds: number[], votes: Votes): Votes {
  const out: Votes = {}
  for (const id of fileIds) out[id] = votes[id]
  return out
}

/** Server calls to restore a snapshot: 1 keep, 0 delete, -1 or none removes the server vote. */
export function undoPlan(prev: Votes): { keep: number[]; del: number[]; remove: number[] } {
  const keep: number[] = []
  const del: number[] = []
  const remove: number[] = []
  for (const [k, v] of Object.entries(prev)) {
    const id = Number(k)
    if (v === 1) keep.push(id)
    else if (v === 0) del.push(id)
    else remove.push(id)
  }
  return { keep, del, remove }
}

/** Local votes after undo: snapshot values restored, missing ones removed. */
export function applySnapshot(votes: Votes, prev: Votes): Votes {
  const out: Votes = { ...votes }
  for (const [k, v] of Object.entries(prev)) {
    if (v === undefined) delete out[Number(k)]
    else out[Number(k)] = v
  }
  return out
}

/** All photo ids of a folder: photos plus the images of its clusters, without duplicates. */
export function folderPhotoIds(photos: Array<{ fileId: number }>, series: FlowSeries[]): number[] {
  const ids = new Set<number>()
  for (const p of photos) ids.add(p.fileId)
  for (const s of series) for (const img of s.images) ids.add(img.fileId)
  return [...ids]
}

/** Reset of one folder: only its photos with vote 0 or 1 go to the server; votes of other photos are never included. */
export function resetIds(folderIds: number[], votes: Votes): number[] {
  const out = new Set<number>()
  for (const id of folderIds) {
    const v = votes[id]
    if (v === 0 || v === 1) out.add(id)
  }
  return [...out]
}

/** Keep, delete and skip counts for the photos of one folder only. */
export function folderStats(folderIds: number[], votes: Votes): { keep: number; delete: number; skip: number } {
  let keep = 0, del = 0, skip = 0
  for (const id of new Set(folderIds)) {
    const v = votes[id]
    if (v === 1) keep++
    else if (v === 0) del++
    else if (v === -1) skip++
  }
  return { keep, delete: del, skip }
}

/** Run fn for every item with at most `limit` calls at the same time; returns the items that succeeded. */
export async function runLimited<T>(items: T[], limit: number, fn: (item: T) => Promise<unknown>): Promise<T[]> {
  const ok: T[] = []
  let next = 0
  async function worker() {
    while (next < items.length) {
      const item = items[next++]
      try { await fn(item); ok.push(item) } catch (e) { /* counted as failed */ }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return ok
}

/** Number of photos of a series that have an entry in scores. */
export function ratedCount(images: Array<{ fileId: number }>, scores: Map<number, unknown>): number {
  return images.filter((img) => scores.has(img.fileId)).length
}
