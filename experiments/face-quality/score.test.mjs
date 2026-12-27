import { test } from 'node:test';
import assert from 'node:assert/strict';
import { photoScore, rank, reason, laplacianVariance, compareScores } from './score.js';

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

test('count beats everything', () => {
  const r = rank([s(1, 0, 1, 1000, 'a'), s(2, 2, 0, 1, 'b')]);
  assert.deepEqual(names(r), ['b', 'a']);
});

test('same count: fewer closed eyes wins', () => {
  const r = rank([s(2, 1, 0.9, 1000, 'a'), s(2, 0, 0.1, 1, 'b')]);
  assert.deepEqual(names(r), ['b', 'a']);
});

test('then smile, differences below 0.1 count as equal', () => {
  assert.deepEqual(names(rank([s(1, 0, 0.2, 100, 'a'), s(1, 0, 0.5, 1, 'b')])), ['b', 'a']);
  // 0.12 vs 0.14 is equal, sharpness decides
  assert.deepEqual(names(rank([s(1, 0, 0.14, 10, 'a'), s(1, 0, 0.12, 20, 'b')])), ['b', 'a']);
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
  check(s(2, 0, 0.3, 9), s(2, 0, 0.3, 1), 'Schärfer');
  check(s(0, 0, 0, 9), s(0, 0, 0, 1), 'Schärfer');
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
