// Face measurements in the browser with MediaPipe Face Landmarker.
// Faces are rated only at the positions found by Recognize (no free search).
// Photos never leave the device and the Nextcloud server.
//
// @mediapipe/tasks-vision is pinned to 0.10.35 on purpose: from 1.0 on the
// package sends usage statistics. Do not update without checking for telemetry.
import type { FaceLandmarker } from '@mediapipe/tasks-vision'
import { generateUrl } from '@/utils/helpers'
import { laplacianVariance, toGray, type FaceMeasure } from './score'
import type { FaceBox, Measurement } from './cache'

const CROP_SIZE = 512
const SHARP_SIZE = 128
const WHOLE_SHARP_EDGE = 512
/** Faces narrower than this (preview pixels) get no blink/smile rating. */
export const MIN_FACE_PX = 48
const APP_ID = 'collaborativephotocleanup'

interface Rect { x: number; y: number; w: number; h: number }

let landmarkerPromise: Promise<FaceLandmarker> | null = null

/** Base path of the WASM files; the app may live in custom_apps. */
export function wasmBasePath(): string {
  const oc = (window as unknown as { OC?: { appswebroots?: Record<string, string> } }).OC
  const root = oc?.appswebroots?.[APP_ID] ?? ((window.OC?.getRootPath() || '') + '/apps/' + APP_ID)
  return root.replace(/\/$/, '') + '/js/mediapipe'
}

async function fetchModel(): Promise<Uint8Array> {
  const res = await fetch(generateUrl('api/v1/face-model'), { credentials: 'same-origin' })
  if (!res.ok) throw new Error('Modell konnte nicht geladen werden (' + res.status + ')')
  return new Uint8Array(await res.arrayBuffer())
}

/**
 * The single landmarker instance, created on first use (GPU, otherwise CPU).
 * A failed start is not retried until resetLandmarker() is called.
 */
export function loadLandmarker(): Promise<FaceLandmarker> {
  if (landmarkerPromise) return landmarkerPromise
  landmarkerPromise = (async () => {
    const vision = await import('@mediapipe/tasks-vision')
    const [fileset, model] = await Promise.all([
      vision.FilesetResolver.forVisionTasks(wasmBasePath()),
      fetchModel(),
    ])
    const options = (delegate: 'GPU' | 'CPU') => ({
      baseOptions: { modelAssetBuffer: model, delegate },
      runningMode: 'IMAGE' as const,
      numFaces: 5,
      outputFaceBlendshapes: true,
    })
    try {
      return await vision.FaceLandmarker.createFromOptions(fileset, options('GPU'))
    } catch (err) {
      console.warn('GPU delegate failed, using CPU', err)
      return await vision.FaceLandmarker.createFromOptions(fileset, options('CPU'))
    }
  })()
  return landmarkerPromise
}

export function resetLandmarker(): void {
  landmarkerPromise = null
}

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w))
  c.height = Math.max(1, Math.round(h))
  return c
}

function ctx2d(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('Canvas not available')
  return ctx
}

async function loadImage(url: string, signal?: AbortSignal): Promise<HTMLCanvasElement> {
  const res = await fetch(url, { credentials: 'same-origin', signal })
  if (!res.ok) throw new Error('Vorschau konnte nicht geladen werden (' + res.status + ')')
  const bitmap = await createImageBitmap(await res.blob())
  try {
    const canvas = makeCanvas(bitmap.width, bitmap.height)
    ctx2d(canvas).drawImage(bitmap, 0, 0)
    return canvas
  } finally {
    bitmap.close()
  }
}

function center(r: Rect): { x: number; y: number } {
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 }
}

/** Square region around a rect, scaled by factor, limited to the image. */
function squareAround(r: Rect, factor: number, W: number, H: number): Rect {
  const c = center(r)
  let side = Math.max(r.w, r.h) * factor
  side = Math.min(side, W, H)
  const x = Math.min(Math.max(0, c.x - side / 2), W - side)
  const y = Math.min(Math.max(0, c.y - side / 2), H - side)
  return { x, y, w: side, h: side }
}

/** Laplacian variance of a region scaled to outW x outH grayscale. */
function regionSharpness(source: HTMLCanvasElement, r: Rect, outW: number, outH: number): number {
  const canvas = makeCanvas(outW, outH)
  const ctx = ctx2d(canvas)
  ctx.drawImage(source, r.x, r.y, r.w, r.h, 0, 0, canvas.width, canvas.height)
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data
  return laplacianVariance(toGray(data, canvas.width, canvas.height), canvas.width, canvas.height)
}

function wholeSharpness(source: HTMLCanvasElement): number {
  const scale = Math.min(1, WHOLE_SHARP_EDGE / Math.max(source.width, source.height))
  return regionSharpness(source, { x: 0, y: 0, w: source.width, h: source.height },
    source.width * scale, source.height * scale)
}

function avg(a: number | undefined, b: number | undefined): number {
  return ((a || 0) + (b || 0)) / 2
}

/** Relative box [x, y, w, h] (0..1, top left corner) to pixels, limited to the image. */
function toRect(box: FaceBox, W: number, H: number): Rect | null {
  const x0 = Math.max(0, Math.min(1, box[0])) * W
  const y0 = Math.max(0, Math.min(1, box[1])) * H
  const x1 = Math.max(0, Math.min(1, box[0] + box[2])) * W
  const y1 = Math.max(0, Math.min(1, box[1] + box[3])) * H
  if (x1 - x0 < 1 || y1 - y0 < 1) return null
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}

/** Blink and smile of the landmarker face closest to the box centre, or null. */
function rateAt(landmarker: FaceLandmarker, source: HTMLCanvasElement, face: Rect): { blink: number; smile: number } | null {
  const crop = squareAround(face, 2, source.width, source.height)
  const canvas = makeCanvas(CROP_SIZE, CROP_SIZE)
  ctx2d(canvas).drawImage(source, crop.x, crop.y, crop.w, crop.h, 0, 0, CROP_SIZE, CROP_SIZE)
  const result = landmarker.detect(canvas)
  const list = result?.faceLandmarks || []
  const fc = center(face)
  let chosen = -1
  let bestDist = face.w / 2
  for (let i = 0; i < list.length; i++) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
    for (const p of list[i]) {
      if (p.x < minX) minX = p.x
      if (p.y < minY) minY = p.y
      if (p.x > maxX) maxX = p.x
      if (p.y > maxY) maxY = p.y
    }
    const cx = crop.x + ((minX + maxX) / 2) * crop.w
    const cy = crop.y + ((minY + maxY) / 2) * crop.h
    const d = Math.hypot(cx - fc.x, cy - fc.y)
    if (d <= bestDist) { bestDist = d; chosen = i }
  }
  if (chosen < 0) return null
  const shapes: Record<string, number> = {}
  for (const c of result.faceBlendshapes?.[chosen]?.categories || []) shapes[c.categoryName] = c.score
  return {
    blink: avg(shapes.eyeBlinkLeft, shapes.eyeBlinkRight),
    smile: avg(shapes.mouthSmileLeft, shapes.mouthSmileRight),
  }
}

/**
 * Rate one preview image at the given face boxes. Call sequentially.
 * options.landmarker: undefined loads the shared instance on first use,
 * null measures only sharpness and count.
 * The sharpness of the whole image is always measured (wholeSharp).
 */
export async function rateImage(
  url: string,
  boxes: FaceBox[],
  options: { landmarker?: FaceLandmarker | null; signal?: AbortSignal } = {},
): Promise<Measurement> {
  const landmarker = options.landmarker === undefined ? await loadLandmarker() : options.landmarker
  let source: HTMLCanvasElement | null = await loadImage(url, options.signal)
  try {
    const W = source.width
    const H = source.height
    const faces: FaceMeasure[] = []
    for (const box of Array.isArray(boxes) ? boxes : []) {
      const rect = toRect(box, W, H)
      if (!rect) continue
      const sharp = regionSharpness(source, rect, SHARP_SIZE, SHARP_SIZE)
      let rated: { blink: number; smile: number } | null = null
      if (landmarker && rect.w >= MIN_FACE_PX) rated = rateAt(landmarker, source, rect)
      faces.push({ blink: rated ? rated.blink : null, smile: rated ? rated.smile : null, sharp })
    }
    // Always measured: the series ranking may compare whole images instead of faces.
    const wholeSharp = wholeSharpness(source)
    return { faces, wholeSharp }
  } finally {
    // Release canvas memory early (important on phones).
    source.width = 0
    source.height = 0
    source = null
  }
}
