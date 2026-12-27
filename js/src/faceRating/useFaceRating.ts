// Rate the photos of clusters one after another (interface for the sections view).
import { previewUrl } from '@/utils/previewUrl'
import { getCached, putCached, type FaceBox, type Measurement } from './cache'
import { loadLandmarker, rateImage } from './detect'
import { photoScore, splitCluster, type PhotoScore, type SplitResult } from './score'
import { getBlinkLimit, getSharpTolerance } from './settings'

const PREVIEW_SIZE = 1024

/** Minimal image data needed for rating (matches ClusterImage plus faceBoxes). */
export interface RatingImage {
  fileId: number
  size: number
  faceBoxes?: FaceBox[]
}

export interface RatingCluster<I extends RatingImage = RatingImage> {
  id: number
  images: I[]
}

/** One photo of a cluster with its score; score is null if it could not be rated. */
export interface RatedPhoto<I extends RatingImage = RatingImage> {
  image: I
  score: PhotoScore | null
}

/** Result per cluster: split of the rated photos plus the photos that could not be rated. */
export interface ClusterRating<I extends RatingImage = RatingImage> {
  clusterId: number
  split: SplitResult<RatedPhoto<I>>
  unrated: I[]
}

export interface RatingProgress {
  done: number
  total: number
  /** "fertig/gesamt" */
  text: string
}

export interface RateOptions {
  /** Called once if the landmarker does not start; rating continues with sharpness and count. */
  onWarning?: (message: string) => void
  /** Filled with the score of every rated photo (fileId → score, null if it could not be rated). */
  scores?: Map<number, PhotoScore | null>
}

function boxesOf(image: RatingImage): FaceBox[] {
  return Array.isArray(image.faceBoxes) ? image.faceBoxes : []
}

/**
 * Rate all photos of the clusters sequentially and split each cluster.
 * Single errors mark the photo as unrated. Throws an AbortError if aborted.
 */
export async function rateClusters<I extends RatingImage>(
  clusters: RatingCluster<I>[],
  onProgress?: (p: RatingProgress) => void,
  signal?: AbortSignal,
  options: RateOptions = {},
): Promise<Map<number, ClusterRating<I>>> {
  const blinkLimit = getBlinkLimit()
  const tolerance = getSharpTolerance()
  const total = clusters.reduce((n, c) => n + c.images.length, 0)
  let done = 0
  let landmarkerFailed = false
  const report = () => onProgress?.({ done, total, text: done + '/' + total })
  const checkAbort = () => {
    if (signal?.aborted) throw new DOMException('Bewertung abgebrochen', 'AbortError')
  }

  async function measure(image: I): Promise<Measurement | null> {
    const boxes = boxesOf(image)
    const cached = await getCached(image.fileId, image.size, boxes)
    if (cached) return cached
    let landmarker = null
    if (!landmarkerFailed && boxes.length > 0) {
      try {
        landmarker = await loadLandmarker()
      } catch (err) {
        landmarkerFailed = true
        console.warn('Face landmarker failed to start', err)
        options.onWarning?.('Gesichtserkennung konnte nicht starten, bewertet wird nur nach Schärfe und Anzahl der Gesichter.')
      }
    }
    const m = await rateImage(previewUrl(image.fileId, PREVIEW_SIZE, PREVIEW_SIZE), boxes, { landmarker, signal })
    // Results without landmarker are incomplete and therefore not cached.
    if (landmarker || boxes.length === 0) await putCached(image.fileId, image.size, boxes, m)
    return m
  }

  const result = new Map<number, ClusterRating<I>>()
  report()
  for (const cluster of clusters) {
    const rated: RatedPhoto<I>[] = []
    const unrated: I[] = []
    for (const image of cluster.images) {
      checkAbort()
      let score: PhotoScore | null = null
      try {
        const m = await measure(image)
        if (m) score = photoScore(m.faces, m.wholeSharp, blinkLimit)
      } catch (err) {
        checkAbort()
        console.warn('Rating failed for file ' + image.fileId, err)
      }
      options.scores?.set(image.fileId, score)
      if (score) rated.push({ image, score })
      else unrated.push(image)
      done++
      report()
    }
    const split = splitCluster(rated as Array<RatedPhoto<I> & { score: PhotoScore }>, tolerance)
    result.set(cluster.id, { clusterId: cluster.id, split, unrated })
  }
  return result
}
