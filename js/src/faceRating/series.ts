// Ranking of the photos of one series for the series screen (pure, no DOM).
import {
  groupMaxSharp, inSharpBand, rank, smileStep, splitCluster,
  DEFAULT_SHARP_TOLERANCE, type PhotoScore,
} from './score'

/** Photos up to this pHash distance (of 256 bits) count as nearly the same. */
export const NEAR_SAME = 12

export const REASON_BEST = 'bestes Foto'
export const REASON_FACES = 'weniger Gesichter'
export const REASON_SHARP = 'unschärfer'
export const REASON_EYES = 'Augen zu'
export const REASON_SMILE = 'weniger Lächeln'
export const REASON_SAME = 'praktisch gleich'
export const REASON_UNRATED = 'nicht bewertet'

export interface SeriesImage {
  fileId: number
  /** pHash as hex string (256 bits = 64 hex chars). */
  phash?: string | null
}

export interface RankedPhoto {
  fileId: number
  /** 1 = best. */
  rank: number
  /** Short German reason. */
  reason: string
  /** Proposal for the star (keep). */
  proposed: boolean
}

/** Votes per file id: 1 keep, 0 delete, -1 skipped, undefined no vote. */
export type Votes = Record<number, number | undefined>

/** Stars per file id: true = keep. */
export type Stars = Record<number, boolean>

const HEX = /^[0-9a-f]+$/i
const BITS = [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4]

/** Hamming distance of two hex hashes; invalid or different lengths give Infinity. */
export function hamming(a: string | null | undefined, b: string | null | undefined): number {
  if (typeof a !== 'string' || typeof b !== 'string') return Infinity
  if (a.length === 0 || a.length !== b.length || !HEX.test(a) || !HEX.test(b)) return Infinity
  let d = 0
  for (let i = 0; i < a.length; i++) {
    d += BITS[parseInt(a[i], 16) ^ parseInt(b[i], 16)]
  }
  return d
}

/**
 * Groups of nearly identical photos (distance <= NEAR_SAME, transitive).
 * Every photo is in exactly one group; groups and members keep the input order.
 */
export function nearSameGroups<T extends SeriesImage>(images: T[]): T[][] {
  const list = Array.isArray(images) ? images : []
  const parent = list.map((_, i) => i)
  const find = (x: number): number => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]]
      x = parent[x]
    }
    return x
  }
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      if (hamming(list[i].phash, list[j].phash) <= NEAR_SAME) {
        const ri = find(i)
        const rj = find(j)
        if (ri !== rj) parent[Math.max(ri, rj)] = Math.min(ri, rj)
      }
    }
  }
  const groups = new Map<number, T[]>()
  list.forEach((img, i) => {
    const r = find(i)
    const g = groups.get(r)
    if (g) g.push(img)
    else groups.set(r, [img])
  })
  return [...groups.values()]
}

interface Item {
  fileId: number
  score: PhotoScore
}

function mean(values: number[]): number {
  if (values.length === 0) return 0
  return values.reduce((s, v) => s + v, 0) / values.length
}

/**
 * Face count tie: inside a group of nearly identical photos the detection only
 * fluctuated, so every photo gets the highest count of its group. If one of them
 * had 0 faces, the whole series compares the sharpness of the whole image; a photo
 * without own face measurement counts with 0 closed eyes and the mean smile of its
 * group. Works on copies, the input scores are never changed.
 */
export function tiedScores(images: SeriesImage[], scores: Map<number, PhotoScore | null>): Map<number, PhotoScore> {
  const rated = images.filter((img) => !!scores.get(img.fileId))
  const out = new Map<number, PhotoScore>()
  for (const img of rated) out.set(img.fileId, { ...(scores.get(img.fileId) as PhotoScore) })
  let wholeMode = false
  const tied: Array<{ members: SeriesImage[]; smile: number }> = []
  for (const group of nearSameGroups(rated)) {
    if (group.length < 2) continue
    const orig = group.map((img) => scores.get(img.fileId) as PhotoScore)
    const counts = orig.map((s) => s.count)
    const max = Math.max(...counts)
    if (counts.every((c) => c === max)) continue
    if (counts.includes(0)) wholeMode = true
    const smile = mean(orig.filter((s) => s.count > 0).map((s) => s.smile))
    tied.push({ members: group, smile })
    for (const img of group) (out.get(img.fileId) as PhotoScore).count = max
  }
  if (wholeMode) {
    for (const img of rated) {
      const s = out.get(img.fileId) as PhotoScore
      const o = scores.get(img.fileId) as PhotoScore
      s.sharp = typeof o.whole === 'number' && o.whole > 0 ? o.whole : o.sharp
    }
    for (const t of tied) {
      for (const img of t.members) {
        if ((scores.get(img.fileId) as PhotoScore).count !== 0) continue
        const s = out.get(img.fileId) as PhotoScore
        s.closed = 0
        s.smile = t.smile
      }
    }
  }
  return out
}

function loseReason(best: PhotoScore, other: PhotoScore, max: { face: number; none: number }, tolerance: number): string {
  const bFace = best.count > 0
  const oFace = other.count > 0
  if (bFace !== oFace) return REASON_FACES
  const m = bFace ? max.face : max.none
  if (inSharpBand(best.sharp, m, tolerance) !== inSharpBand(other.sharp, m, tolerance)) return REASON_SHARP
  if (best.count !== other.count) return REASON_FACES
  if (best.closed !== other.closed) return REASON_EYES
  if (smileStep(best.smile) !== smileStep(other.smile)) return REASON_SMILE
  return REASON_SAME
}

/**
 * Photos of a series from best to worst, after the face count tie.
 * Unrated photos come last, are proposed and have the reason "nicht bewertet".
 * If no photo is rated, the API order is kept and every photo is proposed.
 */
export function rankSeries(
  images: SeriesImage[],
  scores: Map<number, PhotoScore | null>,
  tolerance: number = DEFAULT_SHARP_TOLERANCE,
): RankedPhoto[] {
  const list = Array.isArray(images) ? images : []
  const tiedMap = tiedScores(list, scores)
  const items: Item[] = []
  const unrated: number[] = []
  for (const img of list) {
    const s = tiedMap.get(img.fileId)
    if (s) items.push({ fileId: img.fileId, score: s })
    else unrated.push(img.fileId)
  }
  const result: RankedPhoto[] = []
  if (items.length > 0) {
    const order = rank(items, tolerance)
    const good = new Set(splitCluster(items, tolerance).good.map((x) => x.fileId))
    const max = groupMaxSharp(items.map((x) => x.score))
    const best = order[0]
    order.forEach((x, i) => {
      result.push({
        fileId: x.fileId,
        rank: i + 1,
        reason: i === 0 ? REASON_BEST : loseReason(best.score, x.score, max, tolerance),
        proposed: good.has(x.fileId),
      })
    })
  }
  for (const fileId of unrated) {
    result.push({ fileId, rank: result.length + 1, reason: REASON_UNRATED, proposed: true })
  }
  return result
}

/** Vote 1 = star, vote 0 = no star, otherwise (no vote or skipped) the proposal. */
export function initialStars(ranked: RankedPhoto[], votes: Votes): Stars {
  const stars: Stars = {}
  for (const r of ranked) {
    const v = votes[r.fileId]
    stars[r.fileId] = v === 1 ? true : v === 0 ? false : r.proposed
  }
  return stars
}

/** True if at least one photo has no vote or was skipped (-1). */
export function isOpenSeries(images: SeriesImage[], votes: Votes): boolean {
  return images.some((img) => {
    const v = votes[img.fileId]
    return v === undefined || v === -1
  })
}

/** Votes to send: star = 1 (keep), no star = 0 (marked for deletion). */
export function votesForStars(images: SeriesImage[], stars: Stars): Array<{ fileId: number; vote: number }> {
  return images.map((img) => ({ fileId: img.fileId, vote: stars[img.fileId] ? 1 : 0 }))
}
