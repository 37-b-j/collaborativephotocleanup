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

/** Number of photos of a series that have an entry in scores. */
export function ratedCount(images: Array<{ fileId: number }>, scores: Map<number, unknown>): number {
  return images.filter((img) => scores.has(img.fileId)).length
}
