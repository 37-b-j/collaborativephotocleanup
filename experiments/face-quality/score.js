// Pure scoring functions (no DOM). Used by main.js and score.test.mjs.

export const DEFAULT_BLINK_LIMIT = 0.5;

function mean(values) {
  if (values.length === 0) return 0;
  let sum = 0;
  for (const v of values) sum += v;
  return sum / values.length;
}

/**
 * Score one photo.
 * @param {Array<{blink:number, smile:number, sharp:number}>} faces
 * @param {number} wholeSharp sharpness of the whole image (used without faces)
 * @param {number} blinkLimit a face counts as "eyes closed" if blink > blinkLimit
 * @returns {{count:number, closed:number, smile:number, sharp:number}}
 */
export function photoScore(faces, wholeSharp, blinkLimit = DEFAULT_BLINK_LIMIT) {
  const list = Array.isArray(faces) ? faces : [];
  const limit = Number.isFinite(blinkLimit) ? blinkLimit : DEFAULT_BLINK_LIMIT;
  const count = list.length;
  const closed = list.filter((f) => f.blink > limit).length;
  const smile = mean(list.map((f) => f.smile));
  const sharp = count > 0 ? mean(list.map((f) => f.sharp)) : (wholeSharp || 0);
  return { count, closed, smile, sharp };
}

// Smile is compared in steps of 0.1 so that the comparison stays transitive.
export function smileStep(smile) {
  return Math.round((smile || 0) * 10);
}

function scoreOf(photo) {
  return photo && photo.score ? photo.score : photo;
}

// Negative if a is better than b, positive if b is better, 0 if equal.
export function compareScores(a, b) {
  if (a.count !== b.count) return b.count - a.count;
  if (a.closed !== b.closed) return a.closed - b.closed;
  const sa = smileStep(a.smile);
  const sb = smileStep(b.smile);
  if (sa !== sb) return sb - sa;
  if (a.sharp !== b.sharp) return b.sharp - a.sharp;
  return 0;
}

/**
 * Sort photos from best to worst. Items are either score objects or objects
 * with a `score` property. Input order breaks ties. Returns a new array.
 */
export function rank(photos) {
  return photos
    .map((photo, index) => ({ photo, index }))
    .sort((x, y) => compareScores(scoreOf(x.photo), scoreOf(y.photo)) || x.index - y.index)
    .map((x) => x.photo);
}

/**
 * Short German sentence explaining why `best` won against the others.
 */
export function reason(best, others) {
  const b = scoreOf(best);
  const rest = (others || []).filter((o) => o !== best);
  if (rest.length === 0) return 'Nur ein Foto bewertet';
  const r = scoreOf(rank(rest)[0]);
  if (b.count !== r.count) return b.count > r.count ? 'Mehr Gesichter' : 'Weniger Gesichter';
  if (b.closed !== r.closed) {
    return b.closed === 0 ? 'Alle Augen offen' : 'Weniger geschlossene Augen';
  }
  if (smileStep(b.smile) !== smileStep(r.smile)) return 'Mehr Lächeln';
  if (b.sharp !== r.sharp) return 'Schärfer';
  return 'Gleichwertig, das erste Foto gewinnt';
}

/**
 * Variance of the 4-neighbour Laplacian over a grayscale image.
 * @param {ArrayLike<number>} gray w*h values
 */
export function laplacianVariance(gray, w, h) {
  if (w < 3 || h < 3) return 0;
  let sum = 0;
  let sumSq = 0;
  let n = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const l = 4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - w] - gray[i + w];
      sum += l;
      sumSq += l * l;
      n++;
    }
  }
  const m = sum / n;
  return Math.max(0, sumSq / n - m * m);
}

/**
 * Convert RGBA pixel data to grayscale (Rec. 601 luma).
 */
export function toGray(rgba, w, h) {
  const gray = new Float32Array(w * h);
  for (let i = 0, j = 0; i < gray.length; i++, j += 4) {
    gray[i] = 0.299 * rgba[j] + 0.587 * rgba[j + 1] + 0.114 * rgba[j + 2];
  }
  return gray;
}
