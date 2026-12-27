// Build the lists of the sections "Gut", "Schlecht" and "Einzelfotos" (pure, no DOM).
import { splitCluster, type PhotoScore } from './score'

export type SectionKey = 'good' | 'bad' | 'single'

export interface SectionPhoto {
  fileId: number
}

export interface SectionCluster {
  id: number
  images: SectionPhoto[]
  /** Server favorite, used only if no photo of the series could be rated. */
  favorite?: SectionPhoto | null
  favorites?: number[]
}

/** Votes per file id: 1 keep, 0 delete, -1 skipped, undefined no vote. */
export type Votes = Record<number, number | undefined>

export interface BadEntry {
  fileId: number
  /** Best photo of the series. */
  bestId: number
  /** Short German reason why this photo is worse than the best. */
  reason: string
}

/** Best and good photos of one series among the photos not marked for deletion. */
export interface ClusterPick {
  bestId: number
  goodIds: number[]
  /** False if no candidate could be rated (server favorites are used). */
  rated: boolean
}

export interface Sections {
  good: number[]
  bad: BadEntry[]
  single: number[]
  picks: Map<number, ClusterPick>
}

/** A photo is open if it has no vote or was skipped. */
export function isOpen(votes: Votes, fileId: number): boolean {
  const v = votes[fileId]
  return v === undefined || v === -1
}

interface Candidate {
  fileId: number
  score: PhotoScore
}

function serverGood(cluster: SectionCluster, candidates: number[]): ClusterPick {
  const fav = cluster.favorites?.length ? cluster.favorites : (cluster.favorite ? [cluster.favorite.fileId] : [])
  const bestId = fav.find((id) => candidates.includes(id)) ?? candidates[0]
  // Without any rating every candidate counts as good.
  return { bestId, goodIds: candidates.slice(), rated: false }
}

/**
 * Split all series into good and bad photos and collect the single photos.
 * - Candidates of a series are photos not marked for deletion (vote !== 0).
 * - Photos without score are always good. If no candidate is rated, all are good.
 * - The lists only contain open photos (no vote or skipped); every open photo
 *   appears in exactly one list. Kept photos still take part in the comparison.
 * - `folderPhotoIds` are all photos of the folder; those in no series are single photos.
 */
export function buildSections(
  clusters: SectionCluster[],
  scores: Map<number, PhotoScore | null>,
  votes: Votes,
  tolerance: number,
  folderPhotoIds: number[] = [],
): Sections {
  const good: number[] = []
  const bad: BadEntry[] = []
  const single: number[] = []
  const picks = new Map<number, ClusterPick>()
  const inSeries = new Set<number>()
  const listed = new Set<number>()
  const addGood = (id: number) => {
    if (listed.has(id) || !isOpen(votes, id)) return
    listed.add(id)
    good.push(id)
  }

  for (const cluster of clusters) {
    const ids: number[] = []
    for (const img of cluster.images) {
      inSeries.add(img.fileId)
      if (!ids.includes(img.fileId)) ids.push(img.fileId)
    }
    const candidates = ids.filter((id) => votes[id] !== 0)
    if (candidates.length === 0) continue
    const rated: Candidate[] = []
    const unrated: number[] = []
    for (const id of candidates) {
      const score = scores.get(id)
      if (score) rated.push({ fileId: id, score })
      else unrated.push(id)
    }
    if (rated.length === 0 || candidates.length === 1) {
      const pick = rated.length === 0 ? serverGood(cluster, candidates) : { bestId: candidates[0], goodIds: candidates.slice(), rated: true }
      picks.set(cluster.id, pick)
      for (const id of pick.goodIds) addGood(id)
      continue
    }
    const split = splitCluster(rated, tolerance)
    const bestId = (split.best as Candidate).fileId
    const goodIds = [...split.good.map((c) => c.fileId), ...unrated]
    picks.set(cluster.id, { bestId, goodIds, rated: true })
    for (const id of goodIds) addGood(id)
    split.bad.forEach((c, i) => {
      if (listed.has(c.fileId) || !isOpen(votes, c.fileId)) return
      listed.add(c.fileId)
      bad.push({ fileId: c.fileId, bestId, reason: split.reason[i] })
    })
  }

  for (const id of folderPhotoIds) {
    if (inSeries.has(id) || listed.has(id) || !isOpen(votes, id)) continue
    listed.add(id)
    single.push(id)
  }
  return { good, bad, single, picks }
}
