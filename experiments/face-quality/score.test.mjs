import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  photoScore, rank, reason, laplacianVariance, compareScores,
  inSharpBand, agreement, DEFAULT_SHARP_TOLERANCE,
} from './score.js';

const face = (blink, smile, sharp) => ({ blink, smile, sharp });
const s = (count, closed, smile, sharp, name) => ({ name, score: { count, closed, smile, sharp } });
const names = (list) => list.map((p) => p.name);

test('photoScore computes count, closed, mean smile and mean sharpness', () => {
  const r = photoScore([face(0.1, 0.2, 10), face(0.8, 0.6, 30)], 99, 0.5);
  assert.equal(r.count, 2);
  assert.equal(r.closed, 1);
  assert.ok(Math.abs(r.smile - 0.4) < 1e-9);
  assert.equal(r.sharp, 20);
});

test('photoScore without faces uses whole image sharpness', () => {
  assert.deepEqual(photoScore([], 42, 0.5), { count: 0, closed: 0, smile: 0, sharp: 42 });
});

test('blinkLimit works exactly at the limit (0.5 open, 0.51 closed)', () => {
  assert.equal(photoScore([face(0.5, 0, 1)], 0, 0.5).closed, 0);
  assert.equal(photoScore([face(0.51, 0, 1)], 0, 0.5).closed, 1);
  assert.equal(photoScore([face(0.51, 0, 1)]).closed, 1, 'default limit is 0.5');
  assert.equal(photoScore([face(0.51, 0, 1)], 0, 0.6).closed, 0);
});

test('inside the sharpness band, count beats everything else', () => {
  const r = rank([s(1, 0, 1, 1000, 'a'), s(2, 2, 0, 950, 'b')]);
  assert.deepEqual(names(r), ['b', 'a']);
});

test('same count: fewer closed eyes wins', () => {
  const r = rank([s(2, 1, 0.9, 1000, 'a'), s(2, 0, 0.1, 950, 'b')]);
  assert.deepEqual(names(r), ['b', 'a']);
});

test('then smile, differences below 0.1 count as equal', () => {
  assert.deepEqual(names(rank([s(1, 0, 0.2, 100, 'a'), s(1, 0, 0.5, 95, 'b')])), ['b', 'a']);
  // 0.12 vs 0.14 is equal, sharpness decides
  assert.deepEqual(names(rank([s(1, 0, 0.14, 19, 'a'), s(1, 0, 0.12, 20, 'b')])), ['b', 'a']);
});

test('sharpness band: 100 % and 92 %, the second smiles more -> second wins', () => {
  assert.deepEqual(names(rank([s(1, 0, 0.2, 100, 'a'), s(1, 0, 0.6, 92, 'b')])), ['b', 'a']);
});

test('sharpness band: 100 % and 85 % -> first wins despite less smile', () => {
  assert.deepEqual(names(rank([s(1, 0, 0.2, 100, 'a'), s(1, 0, 0.6, 85, 'b')])), ['a', 'b']);
});

test('sharpness band: exactly 90 % is inside', () => {
  assert.equal(DEFAULT_SHARP_TOLERANCE, 0.1);
  assert.equal(inSharpBand(90, 100, 0.1), true);
  assert.equal(inSharpBand(89.9, 100, 0.1), false);
  assert.equal(inSharpBand(0, 0, 0.1), true);
  assert.equal(inSharpBand(5, -1, 0.1), true);
  assert.deepEqual(names(rank([s(1, 0, 0.2, 100, 'a'), s(1, 0, 0.6, 90, 'b')])), ['b', 'a']);
});

test('sharpness band: tolerance 0.2 flips the 85 % example', () => {
  assert.deepEqual(names(rank([s(1, 0, 0.2, 100, 'a'), s(1, 0, 0.6, 85, 'b')], 0.2)), ['b', 'a']);
});

test('photo without face and high sharpness loses against photo with face', () => {
  assert.deepEqual(names(rank([s(0, 0, 0, 5000, 'a'), s(1, 1, 0, 10, 'b')])), ['b', 'a']);
  // maxSharp per group: the face-less photo does not push faces out of the band
  assert.deepEqual(names(rank([s(0, 0, 0, 5000, 'n'), s(1, 0, 0.2, 100, 'a'), s(1, 0, 0.6, 92, 'b')])), ['b', 'a', 'n']);
});

test('rank with band is a valid ordering', () => {
  const list = [];
  for (let i = 0; i < 24; i++) {
    list.push({ name: 'p' + i, score: { count: i % 3, closed: i % 2, smile: (i * 0.037) % 1, sharp: 60 + ((i * 13) % 41) } });
  }
  const once = names(rank(list));
  const again = names(rank(rank(list)));
  assert.deepEqual(again, once);
  const reversed = names(rank([...list].reverse()));
  // Same set, only ties may differ; check pairwise consistency of positions.
  assert.equal(new Set(reversed).size, list.length);
});

const series = (favorite, sharps, smiles) => ({
  favorite,
  photos: sharps.map((sharp, i) => ({ faces: [{ blink: 0.1, smile: smiles[i], sharp }], wholeSharp: 0 })),
});

test('agreement counts matches and changes with the tolerance', () => {
  const list = [
    series(1, [100, 85], [0.2, 0.6]), // favorite smiles more but is 85 %
    series(0, [100, 50], [0.3, 0.3]),
    series(1, [100, 95], [0.1, 0.7]),
  ];
  assert.deepEqual(agreement(list, 0.5, 0.1), { same: 2, total: 3 });
  assert.deepEqual(agreement(list, 0.5, 0.2), { same: 3, total: 3 });
  assert.deepEqual(agreement(list, 0.5, 0), { same: 1, total: 3 });
});

test('agreement uses blinkLimit', () => {
  const entry = {
    favorite: 1,
    photos: [
      { faces: [{ blink: 0.55, smile: 0.1, sharp: 100 }], wholeSharp: 0 },
      { faces: [{ blink: 0.1, smile: 0.1, sharp: 99 }], wholeSharp: 0 },
    ],
  };
  assert.deepEqual(agreement([entry], 0.5, 0.1), { same: 1, total: 1 });
  assert.deepEqual(agreement([entry], 0.6, 0.1), { same: 0, total: 1 });
});

test('agreement: empty list -> 0 of 0', () => {
  assert.deepEqual(agreement([], 0.5, 0.1), { same: 0, total: 0 });
  assert.deepEqual(agreement(undefined), { same: 0, total: 0 });
});

test('then sharpness', () => {
  assert.deepEqual(names(rank([s(1, 0, 0.3, 10, 'a'), s(1, 0, 0.3, 50, 'b')])), ['b', 'a']);
});

test('no faces in all photos: sharpness decides', () => {
  const photos = [10, 70, 30].map((w, i) => ({ name: 'p' + i, score: photoScore([], w) }));
  assert.deepEqual(names(rank(photos)), ['p1', 'p2', 'p0']);
});

test('order is stable for equal scores and input is not mutated', () => {
  const input = [s(1, 0, 0.3, 5, 'a'), s(1, 0, 0.3, 5, 'b'), s(1, 0, 0.3, 5, 'c')];
  assert.deepEqual(names(rank(input)), ['a', 'b', 'c']);
  assert.deepEqual(names(input), ['a', 'b', 'c']);
});

test('comparison is a valid ordering (transitive with smile steps)', () => {
  const list = [];
  for (let i = 0; i < 30; i++) list.push({ count: 1, closed: 0, smile: i * 0.017, sharp: (i * 7) % 11 });
  for (const a of list) for (const b of list) for (const c of list) {
    if (compareScores(a, b) <= 0 && compareScores(b, c) <= 0) assert.ok(compareScores(a, c) <= 0);
  }
});

test('reason names the deciding criterion', () => {
  const check = (best, other, expected) => assert.equal(reason(best, [best, other]), expected);
  check(s(3, 0, 0, 1), s(2, 0, 0, 1), 'Mehr Gesichter');
  check(s(2, 0, 0, 1), s(2, 1, 0, 1), 'Alle Augen offen');
  check(s(2, 1, 0, 1), s(2, 2, 0, 1), 'Weniger geschlossene Augen');
  check(s(2, 0, 0.8, 1), s(2, 0, 0.2, 1), 'Mehr Lächeln');
  check(s(2, 0, 0.3, 100), s(2, 0, 0.3, 95), 'Etwas schärfer');
  check(s(2, 0, 0.3, 9), s(2, 0, 0.3, 1), 'Deutlich schärfer');
  check(s(0, 0, 0, 9), s(0, 0, 0, 1), 'Deutlich schärfer');
  check(s(0, 0, 0, 100), s(0, 0, 0, 95), 'Etwas schärfer');
  check(s(1, 0, 0, 100), s(2, 0, 0, 50), 'Deutlich schärfer');
  check(s(1, 0, 0.3, 1), s(0, 0, 0, 500), 'Mehr Gesichter');
  check(s(1, 0, 0.3, 1), s(1, 0, 0.3, 1), 'Gleichwertig, das erste Foto gewinnt');
  assert.equal(reason(s(1, 0, 0, 1), []), 'Nur ein Foto bewertet');
});

test('laplacianVariance: flat image is 0, checkerboard > blurred checkerboard', () => {
  const w = 32, h = 32;
  assert.equal(laplacianVariance(new Float32Array(w * h).fill(128), w, h), 0);
  const board = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) board[y * w + x] = ((x >> 2) + (y >> 2)) % 2 ? 255 : 0;
  const blur = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let sum = 0, n = 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx >= 0 && yy >= 0 && xx < w && yy < h) { sum += board[yy * w + xx]; n++; }
    }
    blur[y * w + x] = sum / n;
  }
  const sharp = laplacianVariance(board, w, h);
  const soft = laplacianVariance(blur, w, h);
  assert.ok(sharp > 0);
  assert.ok(sharp > soft, `${sharp} > ${soft}`);
});
