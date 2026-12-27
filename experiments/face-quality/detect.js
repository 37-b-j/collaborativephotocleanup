// Face detection and per-face measurements with MediaPipe Face Landmarker.
// Everything runs locally in the browser; photos never leave the device.
import { FilesetResolver, FaceLandmarker } from './vendor/vision_bundle.mjs';
import { laplacianVariance, toGray } from './score.js';

const MAX_EDGE = 2560;
const CROP_SIZE = 512;
const THUMB_SIZE = 160;
const SHARP_SIZE = 128;
const WHOLE_SHARP_EDGE = 512;
const TILE_OVERLAP = 0.25;

let landmarker = null;

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

function ctx2d(canvas) {
  return canvas.getContext('2d', { willReadFrequently: true });
}

// base64 text because the web host does not serve .bin files
function decodeBase64Bytes(bytes) {
  const bin = atob(new TextDecoder().decode(bytes).trim());
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Fetch the model with real byte progress. onProgress(loaded, total|0). */
async function fetchModel(onProgress) {
  const url = new URL('./vendor/face_landmarker.txt', import.meta.url);
  const res = await fetch(url);
  if (!res.ok) throw new Error('Modell konnte nicht geladen werden (' + res.status + ')');
  const total = Number(res.headers.get('content-length')) || 0;
  if (!res.body || !res.body.getReader) {
    const buf = new Uint8Array(await res.arrayBuffer());
    if (onProgress) onProgress(buf.length, buf.length);
    return decodeBase64Bytes(buf);
  }
  const reader = res.body.getReader();
  const chunks = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.length;
    if (onProgress) onProgress(loaded, total);
  }
  const out = new Uint8Array(loaded);
  let pos = 0;
  for (const c of chunks) { out.set(c, pos); pos += c.length; }
  return decodeBase64Bytes(out);
}

/** D1: create the landmarker, GPU first, CPU as fallback. */
export async function initDetector(onProgress) {
  if (landmarker) return landmarker;
  const wasmBase = new URL('./vendor/wasm/', import.meta.url).href.replace(/\/$/, '');
  const [fileset, model] = await Promise.all([
    FilesetResolver.forVisionTasks(wasmBase),
    fetchModel(onProgress),
  ]);
  const options = (delegate) => ({
    baseOptions: { modelAssetBuffer: model, delegate },
    runningMode: 'IMAGE',
    numFaces: 10,
    // 0.5 took hands and cookies for faces.
    minFaceDetectionConfidence: 0.7,
    outputFaceBlendshapes: true,
  });
  try {
    landmarker = await FaceLandmarker.createFromOptions(fileset, options('GPU'));
  } catch (err) {
    console.warn('GPU delegate failed, using CPU', err);
    landmarker = await FaceLandmarker.createFromOptions(fileset, options('CPU'));
  }
  return landmarker;
}

/** D2: load a photo with EXIF orientation, scaled to at most MAX_EDGE. */
async function loadImage(file) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const canvas = makeCanvas(bitmap.width * scale, bitmap.height * scale);
    ctx2d(canvas).drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    bitmap.close();
  }
}

function blendshapeMap(entry) {
  const map = {};
  if (entry && entry.categories) {
    for (const c of entry.categories) map[c.categoryName] = c.score;
  }
  return map;
}

/**
 * Run the landmarker on a region of the source canvas, drawn into a canvas of
 * outW x outH. Returns faces with boxes in source coordinates.
 */
function detectRegion(source, sx, sy, sw, sh, outW, outH) {
  const canvas = makeCanvas(outW, outH);
  ctx2d(canvas).drawImage(source, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  const result = landmarker.detect(canvas);
  const faces = [];
  const list = (result && result.faceLandmarks) || [];
  for (let i = 0; i < list.length; i++) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of list[i]) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    const x0 = sx + Math.max(0, minX) * sw;
    const y0 = sy + Math.max(0, minY) * sh;
    const x1 = sx + Math.min(1, maxX) * sw;
    const y1 = sy + Math.min(1, maxY) * sh;
    if (x1 <= x0 || y1 <= y0) continue;
    faces.push({
      box: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 },
      shapes: blendshapeMap(result.faceBlendshapes && result.faceBlendshapes[i]),
    });
  }
  return faces;
}

function center(box) {
  return { x: box.x + box.w / 2, y: box.y + box.h / 2 };
}

/** D3: merge duplicates; whole-image faces win, otherwise the larger one. */
function mergeFaces(faces) {
  const kept = [];
  for (const f of faces) {
    const c = center(f.box);
    let dup = -1;
    for (let i = 0; i < kept.length; i++) {
      const k = kept[i];
      const kc = center(k.box);
      const half = Math.max(f.box.w, k.box.w) / 2;
      if (Math.hypot(c.x - kc.x, c.y - kc.y) < half) { dup = i; break; }
    }
    if (dup < 0) { kept.push(f); continue; }
    const k = kept[dup];
    if (k.whole && !f.whole) continue;
    if (f.whole && !k.whole) { kept[dup] = f; continue; }
    if (f.box.w * f.box.h > k.box.w * k.box.h) kept[dup] = f;
  }
  return kept;
}

/** D3: whole image, then 2x2 and 4x4 tiles (25 % overlap), finds faces from about 4 % of the image width. */
function findFaces(source) {
  const W = source.width, H = source.height;
  const all = detectRegion(source, 0, 0, W, H, W, H).map((f) => ({ ...f, whole: true }));
  for (const n of [2, 4]) {
    const tw = W / (n - (n - 1) * TILE_OVERLAP);
    const th = H / (n - (n - 1) * TILE_OVERLAP);
    for (let row = 0; row < n; row++) {
      for (let col = 0; col < n; col++) {
        const tx = col * tw * (1 - TILE_OVERLAP);
        const ty = row * th * (1 - TILE_OVERLAP);
        for (const f of detectRegion(source, tx, ty, tw, th, tw, th)) all.push({ ...f, whole: false });
      }
    }
  }
  return mergeFaces(all);
}

/** Square region around a box, scaled by factor, limited to the image. */
function squareAround(box, factor, W, H) {
  const c = center(box);
  let side = Math.max(box.w, box.h) * factor;
  side = Math.min(side, W, H);
  const x = Math.min(Math.max(0, c.x - side / 2), W - side);
  const y = Math.min(Math.max(0, c.y - side / 2), H - side);
  return { x, y, w: side, h: side };
}

/** D6: Laplacian variance of a region scaled to outW x outH grayscale. */
function regionSharpness(source, box, outW, outH) {
  const canvas = makeCanvas(outW, outH);
  const ctx = ctx2d(canvas);
  ctx.drawImage(source, box.x, box.y, box.w, box.h, 0, 0, canvas.width, canvas.height);
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  return laplacianVariance(toGray(data, canvas.width, canvas.height), canvas.width, canvas.height);
}

function wholeSharpness(source) {
  const scale = Math.min(1, WHOLE_SHARP_EDGE / Math.max(source.width, source.height));
  return regionSharpness(source, { x: 0, y: 0, w: source.width, h: source.height },
    source.width * scale, source.height * scale);
}

function avg(a, b) {
  return ((a || 0) + (b || 0)) / 2;
}

/** D4 + D5: refine one face on a 512x512 crop and measure it. */
function measureFace(source, face) {
  const crop = squareAround(face.box, 2, source.width, source.height);
  const refined = detectRegion(source, crop.x, crop.y, crop.w, crop.h, CROP_SIZE, CROP_SIZE);
  // The second run finds nothing in the crop: not a face (hand, cookie, ...), drop it.
  if (refined.length === 0) return null;
  const cc = center(crop);
  let chosen = null, bestDist = Infinity;
  for (const r of refined) {
    const rc = center(r.box);
    const d = Math.hypot(rc.x - cc.x, rc.y - cc.y);
    if (d < bestDist) { bestDist = d; chosen = r; }
  }
  const s = chosen.shapes;
  const thumbBox = squareAround(chosen.box, 1.4, source.width, source.height);
  const thumb = makeCanvas(THUMB_SIZE, THUMB_SIZE);
  ctx2d(thumb).drawImage(source, thumbBox.x, thumbBox.y, thumbBox.w, thumbBox.h, 0, 0, THUMB_SIZE, THUMB_SIZE);
  return {
    blink: avg(s.eyeBlinkLeft, s.eyeBlinkRight),
    smile: avg(s.mouthSmileLeft, s.mouthSmileRight),
    sharp: regionSharpness(source, chosen.box, SHARP_SIZE, SHARP_SIZE),
    box: chosen.box,
    thumb,
  };
}

/**
 * Analyse one photo file. Call sequentially, never in parallel.
 * @returns {Promise<{faces: Array, wholeSharp: number, width: number, height: number}>}
 */
export async function analyzePhoto(file) {
  if (!landmarker) throw new Error('Erkennung ist nicht bereit');
  let source = await loadImage(file);
  try {
    const found = findFaces(source);
    // measureFace returns null for false detections; filter before sorting and wholeSharpness.
    const faces = found.map((f) => measureFace(source, f)).filter((f) => f !== null);
    faces.sort((a, b) => a.box.x - b.box.x);
    const wholeSharp = faces.length === 0 ? wholeSharpness(source) : 0;
    return { faces, wholeSharp, width: source.width, height: source.height };
  } finally {
    // Release the large canvas memory early (important on phones).
    source.width = 0;
    source.height = 0;
    source = null;
  }
}
