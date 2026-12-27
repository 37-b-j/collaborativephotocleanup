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

export const DEFAULT_SHARP_TOLERANCE = 0.1;

/**
 * True if `sharp` is within `tolerance` (fraction) of `maxSharp`.
 * Always true when maxSharp <= 0.
 */
export function inSharpBand(sharp, maxSharp, tolerance = DEFAULT_SHARP_TOLERANCE) {
  if (!(maxSharp > 0)) return true;
  const tol = Number.isFinite(tolerance) ? tolerance : DEFAULT_SHARP_TOLERANCE;
  return (sharp || 0) >= maxSharp * (1 - tol);
}

/**
 * Highest sharpness per group: photos with faces and photos without faces
 * (their sharpness is measured differently, so they are never mixed).
 */
export function groupMaxSharp(scores) {
  let face = 0;
  let none = 0;
  for (const s of scores) {
    const v = s.sharp || 0;
    if (s.count > 0) face = Math.max(face, v);
    else none = Math.max(none, v);
  }
  return { face, none };
}

// Precompute sort keys: face group and sharpness band membership.
function keyed(photos, sharpTolerance) {
  const scores = photos.map(scoreOf);
  const max = groupMaxSharp(scores);
  return photos.map((photo, index) => {
    const score = scores[index];
    const hasFace = score.count > 0;
    const band = inSharpBand(score.sharp, hasFace ? max.face : max.none, sharpTolerance);
    return { photo, index, score, hasFace, band };
  });
}

function compareKeyed(x, y) {
  if (x.hasFace !== y.hasFace) return x.hasFace ? -1 : 1;
  if (x.band !== y.band) return x.band ? -1 : 1;
  return compareScores(x.score, y.score) || x.index - y.index;
}

/**
 * Sort photos from best to worst. Items are either score objects or objects
 * with a `score` property. Order: photos with faces first, then inside the
 * sharpness band before outside, then count, closed eyes, smile steps,
 * sharpness, input order. Returns a new array.
 */
export function rank(photos, sharpTolerance = DEFAULT_SHARP_TOLERANCE) {
  return keyed(photos, sharpTolerance).sort(compareKeyed).map((x) => x.photo);
}

/**
 * Short German sentence explaining why `best` won against the others.
 */
export function reason(best, others, sharpTolerance = DEFAULT_SHARP_TOLERANCE) {
  const rest = (others || []).filter((o) => o !== best);
  if (rest.length === 0) return 'Nur ein Foto bewertet';
  const all = keyed([best, ...rest], sharpTolerance);
  const b = all[0];
  const r = all.slice(1).sort(compareKeyed)[0];
  if (b.hasFace !== r.hasFace) return b.hasFace ? 'Mehr Gesichter' : 'Weniger Gesichter';
  if (b.band !== r.band) return b.band ? 'Deutlich schärfer' : 'Weniger scharf';
  const bs = b.score;
  const rs = r.score;
  if (bs.count !== rs.count) return bs.count > rs.count ? 'Mehr Gesichter' : 'Weniger Gesichter';
  if (bs.closed !== rs.closed) {
    return bs.closed === 0 ? 'Alle Augen offen' : 'Weniger geschlossene Augen';
  }
  if (smileStep(bs.smile) !== smileStep(rs.smile)) return 'Mehr Lächeln';
  if (bs.sharp !== rs.sharp) return 'Etwas schärfer';
  return 'Gleichwertig, das erste Foto gewinnt';
}

/**
 * Replay settings on past choices.
 * @param {Array<{favorite:number, photos:Array<{faces:Array<{blink:number, smile:number, sharp:number}>, wholeSharp:number}>}>} series
 * @returns {{same:number, total:number}}
 */
export function agreement(series, blinkLimit = DEFAULT_BLINK_LIMIT, sharpTolerance = DEFAULT_SHARP_TOLERANCE) {
  let same = 0;
  let total = 0;
  for (const entry of Array.isArray(series) ? series : []) {
    const list = entry && Array.isArray(entry.photos) ? entry.photos : [];
    if (list.length === 0 || !Number.isInteger(entry.favorite)) continue;
    if (entry.favorite < 0 || entry.favorite >= list.length) continue;
    const scored = list.map((p, i) => ({ i, score: photoScore(p.faces, p.wholeSharp, blinkLimit) }));
    total++;
    if (rank(scored, sharpTolerance)[0].i === entry.favorite) same++;
  }
  return { same, total };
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
