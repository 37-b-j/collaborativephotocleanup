// Pure scoring functions (no DOM). Ported from the face quality experiment.

export const DEFAULT_BLINK_LIMIT = 0.5
export const DEFAULT_SHARP_TOLERANCE = 0.1

/** Measurements of one face. blink/smile are null if the face could not be rated. */
export interface FaceMeasure {
  blink: number | null
  smile: number | null
  sharp: number
}

export interface PhotoScore {
  count: number
  closed: number
  smile: number
  sharp: number
  /** Sharpness of the whole image, measured even if the photo has faces. */
  whole?: number
}

/** Either a score itself or an object carrying a score. */
export type Scored = PhotoScore | { score: PhotoScore }

export interface SplitResult<T> {
  best: T | null
  good: T[]
  bad: T[]
  /** German reason for each entry of `bad` (same index). */
  reason: string[]
}

export interface AgreementEntry {
  favorite: number
  photos: Array<{ faces: FaceMeasure[]; wholeSharp: number }>
}

function mean(values: number[]): number {
  if (values.length === 0) return 0
  let sum = 0
  for (const v of values) sum += v
  return sum / values.length
}

/**
 * Score one photo. A face without rating (blink/smile null) counts in
 * `count` and `sharp`, but not in `closed` and `smile`.
 */
export function photoScore(
  faces: FaceMeasure[] | null | undefined,
  wholeSharp: number,
  blinkLimit: number = DEFAULT_BLINK_LIMIT,
): PhotoScore {
  const list = Array.isArray(faces) ? faces : []
  const limit = Number.isFinite(blinkLimit) ? blinkLimit : DEFAULT_BLINK_LIMIT
  const count = list.length
  const closed = list.filter((f) => f.blink !== null && f.blink > limit).length
  const smiles = list.filter((f) => f.smile !== null).map((f) => f.smile as number)
  const smile = mean(smiles)
  const sharp = count > 0 ? mean(list.map((f) => f.sharp)) : (wholeSharp || 0)
  return { count, closed, smile, sharp, whole: wholeSharp || 0 }
}

// Smile is compared in steps of 0.1 so that the comparison stays transitive.
export function smileStep(smile: number): number {
  return Math.round((smile || 0) * 10)
}

function scoreOf(photo: Scored): PhotoScore {
  return 'score' in photo && photo.score ? photo.score : (photo as PhotoScore)
}

// Negative if a is better than b, positive if b is better, 0 if equal.
export function compareScores(a: PhotoScore, b: PhotoScore): number {
  if (a.count !== b.count) return b.count - a.count
  if (a.closed !== b.closed) return a.closed - b.closed
  const sa = smileStep(a.smile)
  const sb = smileStep(b.smile)
  if (sa !== sb) return sb - sa
  if (a.sharp !== b.sharp) return b.sharp - a.sharp
  return 0
}

/** True if `sharp` is within `tolerance` (fraction) of `maxSharp`. Always true when maxSharp <= 0. */
export function inSharpBand(sharp: number, maxSharp: number, tolerance: number = DEFAULT_SHARP_TOLERANCE): boolean {
  if (!(maxSharp > 0)) return true
  const tol = Number.isFinite(tolerance) ? tolerance : DEFAULT_SHARP_TOLERANCE
  return (sharp || 0) >= maxSharp * (1 - tol)
}

/** Highest sharpness for photos with faces and for photos without faces (never mixed). */
export function groupMaxSharp(scores: PhotoScore[]): { face: number; none: number } {
  let face = 0
  let none = 0
  for (const s of scores) {
    const v = s.sharp || 0
    if (s.count > 0) face = Math.max(face, v)
    else none = Math.max(none, v)
  }
  return { face, none }
}

interface Keyed<T> {
  photo: T
  index: number
  score: PhotoScore
  hasFace: boolean
  band: boolean
}

function keyed<T extends Scored>(photos: T[], sharpTolerance: number): Keyed<T>[] {
  const scores = photos.map(scoreOf)
  const max = groupMaxSharp(scores)
  return photos.map((photo, index) => {
    const score = scores[index]
    const hasFace = score.count > 0
    const band = inSharpBand(score.sharp, hasFace ? max.face : max.none, sharpTolerance)
    return { photo, index, score, hasFace, band }
  })
}

function compareKeyed<T>(x: Keyed<T>, y: Keyed<T>): number {
  if (x.hasFace !== y.hasFace) return x.hasFace ? -1 : 1
  if (x.band !== y.band) return x.band ? -1 : 1
  return compareScores(x.score, y.score) || x.index - y.index
}

/**
 * Sort photos from best to worst: faces first, then inside the sharpness band,
 * then count, closed eyes, smile steps, sharpness, input order. Returns a new array.
 */
export function rank<T extends Scored>(photos: T[], sharpTolerance: number = DEFAULT_SHARP_TOLERANCE): T[] {
  return keyed(photos, sharpTolerance).sort(compareKeyed).map((x) => x.photo)
}

/** Short German sentence explaining why `best` won against the others. */
export function reason<T extends Scored>(best: T, others: T[] | null | undefined, sharpTolerance: number = DEFAULT_SHARP_TOLERANCE): string {
  const rest = (others || []).filter((o) => o !== best)
  if (rest.length === 0) return 'Nur ein Foto bewertet'
  const all = keyed([best, ...rest], sharpTolerance)
  const b = all[0]
  const r = all.slice(1).sort(compareKeyed)[0]
  if (b.hasFace !== r.hasFace) return b.hasFace ? 'Mehr Gesichter' : 'Weniger Gesichter'
  if (b.band !== r.band) return b.band ? 'Deutlich schärfer' : 'Weniger scharf'
  const bs = b.score
  const rs = r.score
  if (bs.count !== rs.count) return bs.count > rs.count ? 'Mehr Gesichter' : 'Weniger Gesichter'
  if (bs.closed !== rs.closed) {
    return bs.closed === 0 ? 'Alle Augen offen' : 'Weniger geschlossene Augen'
  }
  if (smileStep(bs.smile) !== smileStep(rs.smile)) return 'Mehr Lächeln'
  if (bs.sharp !== rs.sharp) return 'Etwas schärfer'
  return 'Gleichwertig, das erste Foto gewinnt'
}

/**
 * Split a cluster into good and bad photos.
 * good: all photos equal to the best in "has face", sharpness band, count,
 * closed eyes and smile step; only the best if it has no face.
 * bad: the rest in ranking order, each with a short German reason.
 */
export function splitCluster<T extends Scored>(photos: T[], sharpTolerance: number = DEFAULT_SHARP_TOLERANCE): SplitResult<T> {
  if (!Array.isArray(photos) || photos.length === 0) return { best: null, good: [], bad: [], reason: [] }
  const sorted = keyed(photos, sharpTolerance).sort(compareKeyed)
  const b = sorted[0]
  const good: T[] = [b.photo]
  const bad: T[] = []
  const reasons: string[] = []
  for (const x of sorted.slice(1)) {
    const same = b.hasFace
      && x.hasFace
      && x.band === b.band
      && x.score.count === b.score.count
      && x.score.closed === b.score.closed
      && smileStep(x.score.smile) === smileStep(b.score.smile)
    if (same) {
      good.push(x.photo)
      continue
    }
    bad.push(x.photo)
    reasons.push(badReason(b, x))
  }
  return { best: b.photo, good, bad, reason: reasons }
}

function badReason<T>(best: Keyed<T>, other: Keyed<T>): string {
  if (best.hasFace !== other.hasFace) return 'Weniger Gesichter'
  if (best.band !== other.band) return 'Unschärfer'
  if (best.score.count !== other.score.count) return 'Weniger Gesichter'
  if (best.score.closed !== other.score.closed) return 'Augen zu'
  if (smileStep(best.score.smile) !== smileStep(other.score.smile)) return 'Weniger Lächeln'
  return 'Unschärfer'
}

/** Replay settings on past choices. */
export function agreement(
  series: AgreementEntry[] | null | undefined,
  blinkLimit: number = DEFAULT_BLINK_LIMIT,
  sharpTolerance: number = DEFAULT_SHARP_TOLERANCE,
): { same: number; total: number } {
  let same = 0
  let total = 0
  for (const entry of Array.isArray(series) ? series : []) {
    const list = entry && Array.isArray(entry.photos) ? entry.photos : []
    if (list.length === 0 || !Number.isInteger(entry.favorite)) continue
    if (entry.favorite < 0 || entry.favorite >= list.length) continue
    const scored = list.map((p, i) => ({ i, score: photoScore(p.faces, p.wholeSharp, blinkLimit) }))
    total++
    if (rank(scored, sharpTolerance)[0].i === entry.favorite) same++
  }
  return { same, total }
}

/** Variance of the 4-neighbour Laplacian over a grayscale image (w*h values). */
export function laplacianVariance(gray: ArrayLike<number>, w: number, h: number): number {
  if (w < 3 || h < 3) return 0
  let sum = 0
  let sumSq = 0
  let n = 0
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x
      const l = 4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - w] - gray[i + w]
      sum += l
      sumSq += l * l
      n++
    }
  }
  const m = sum / n
  return Math.max(0, sumSq / n - m * m)
}

/** Convert RGBA pixel data to grayscale (Rec. 601 luma). */
export function toGray(rgba: ArrayLike<number>, w: number, h: number): Float32Array {
  const gray = new Float32Array(w * h)
  for (let i = 0, j = 0; i < gray.length; i++, j += 4) {
    gray[i] = 0.299 * rgba[j] + 0.587 * rgba[j + 1] + 0.114 * rgba[j + 2]
  }
  return gray
}
