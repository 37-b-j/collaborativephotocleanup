import { test, expect } from 'vitest'
import {
  photoScore, rank, reason, laplacianVariance, compareScores, splitCluster,
  inSharpBand, agreement, DEFAULT_SHARP_TOLERANCE,
  type FaceMeasure, type PhotoScore, type AgreementEntry,
} from './score'

interface Named { name: string; score: PhotoScore }

const face = (blink: number | null, smile: number | null, sharp: number): FaceMeasure => ({ blink, smile, sharp })
const s = (count: number, closed: number, smile: number, sharp: number, name = ''): Named =>
  ({ name, score: { count, closed, smile, sharp } })
const names = (list: Named[]) => list.map((p) => p.name)

test('photoScore computes count, closed, mean smile and mean sharpness', () => {
  const r = photoScore([face(0.1, 0.2, 10), face(0.8, 0.6, 30)], 99, 0.5)
  expect(r.count).toBe(2)
  expect(r.closed).toBe(1)
  expect(Math.abs(r.smile - 0.4) < 1e-9).toBe(true)
  expect(r.sharp).toBe(20)
})

test('photoScore without faces uses whole image sharpness', () => {
  expect(photoScore([], 42, 0.5)).toEqual({ count: 0, closed: 0, smile: 0, sharp: 42, whole: 42 })
})

test('face without rating counts in count and sharp, not in closed and smile', () => {
  const r = photoScore([face(null, null, 10), face(0.8, 0.6, 30)], 99, 0.5)
  expect(r.count).toBe(2)
  expect(r.closed).toBe(1)
  expect(Math.abs(r.smile - 0.6) < 1e-9).toBe(true)
  expect(r.sharp).toBe(20)
  expect(photoScore([face(null, null, 7)], 99, 0.5)).toEqual({ count: 1, closed: 0, smile: 0, sharp: 7, whole: 99 })
})

test('blinkLimit works exactly at the limit (0.5 open, 0.51 closed)', () => {
  expect(photoScore([face(0.5, 0, 1)], 0, 0.5).closed).toBe(0)
  expect(photoScore([face(0.51, 0, 1)], 0, 0.5).closed).toBe(1)
  expect(photoScore([face(0.51, 0, 1)], 0).closed).toBe(1)
  expect(photoScore([face(0.51, 0, 1)], 0, 0.6).closed).toBe(0)
})

test('inside the sharpness band, count beats everything else', () => {
  expect(names(rank([s(1, 0, 1, 1000, 'a'), s(2, 2, 0, 950, 'b')]))).toEqual(['b', 'a'])
})

test('same count: fewer closed eyes wins', () => {
  expect(names(rank([s(2, 1, 0.9, 1000, 'a'), s(2, 0, 0.1, 950, 'b')]))).toEqual(['b', 'a'])
})

test('then smile, differences below 0.1 count as equal', () => {
  expect(names(rank([s(1, 0, 0.2, 100, 'a'), s(1, 0, 0.5, 95, 'b')]))).toEqual(['b', 'a'])
  expect(names(rank([s(1, 0, 0.14, 19, 'a'), s(1, 0, 0.12, 20, 'b')]))).toEqual(['b', 'a'])
})

test('sharpness band: 100 % and 92 %, the second smiles more -> second wins', () => {
  expect(names(rank([s(1, 0, 0.2, 100, 'a'), s(1, 0, 0.6, 92, 'b')]))).toEqual(['b', 'a'])
})

test('sharpness band: 100 % and 85 % -> first wins despite less smile', () => {
  expect(names(rank([s(1, 0, 0.2, 100, 'a'), s(1, 0, 0.6, 85, 'b')]))).toEqual(['a', 'b'])
})

test('sharpness band: exactly 90 % is inside', () => {
  expect(DEFAULT_SHARP_TOLERANCE).toBe(0.1)
  expect(inSharpBand(90, 100, 0.1)).toBe(true)
  expect(inSharpBand(89.9, 100, 0.1)).toBe(false)
  expect(inSharpBand(0, 0, 0.1)).toBe(true)
  expect(inSharpBand(5, -1, 0.1)).toBe(true)
  expect(names(rank([s(1, 0, 0.2, 100, 'a'), s(1, 0, 0.6, 90, 'b')]))).toEqual(['b', 'a'])
})

test('sharpness band: tolerance 0.2 flips the 85 % example', () => {
  expect(names(rank([s(1, 0, 0.2, 100, 'a'), s(1, 0, 0.6, 85, 'b')], 0.2))).toEqual(['b', 'a'])
})

test('photo without face and high sharpness loses against photo with face', () => {
  expect(names(rank([s(0, 0, 0, 5000, 'a'), s(1, 1, 0, 10, 'b')]))).toEqual(['b', 'a'])
  expect(names(rank([s(0, 0, 0, 5000, 'n'), s(1, 0, 0.2, 100, 'a'), s(1, 0, 0.6, 92, 'b')]))).toEqual(['b', 'a', 'n'])
})

test('rank with band is a valid ordering', () => {
  const list: Named[] = []
  for (let i = 0; i < 24; i++) {
    list.push({ name: 'p' + i, score: { count: i % 3, closed: i % 2, smile: (i * 0.037) % 1, sharp: 60 + ((i * 13) % 41) } })
  }
  const once = names(rank(list))
  const again = names(rank(rank(list)))
  expect(again).toEqual(once)
  const reversed = names(rank([...list].reverse()))
  expect(new Set(reversed).size).toBe(list.length)
})

const series = (favorite: number, sharps: number[], smiles: number[]): AgreementEntry => ({
  favorite,
  photos: sharps.map((sharp, i) => ({ faces: [{ blink: 0.1, smile: smiles[i], sharp }], wholeSharp: 0 })),
})

test('agreement counts matches and changes with the tolerance', () => {
  const list = [
    series(1, [100, 85], [0.2, 0.6]),
    series(0, [100, 50], [0.3, 0.3]),
    series(1, [100, 95], [0.1, 0.7]),
  ]
  expect(agreement(list, 0.5, 0.1)).toEqual({ same: 2, total: 3 })
  expect(agreement(list, 0.5, 0.2)).toEqual({ same: 3, total: 3 })
  expect(agreement(list, 0.5, 0)).toEqual({ same: 1, total: 3 })
})

test('agreement uses blinkLimit', () => {
  const entry: AgreementEntry = {
    favorite: 1,
    photos: [
      { faces: [{ blink: 0.55, smile: 0.1, sharp: 100 }], wholeSharp: 0 },
      { faces: [{ blink: 0.1, smile: 0.1, sharp: 99 }], wholeSharp: 0 },
    ],
  }
  expect(agreement([entry], 0.5, 0.1)).toEqual({ same: 1, total: 1 })
  expect(agreement([entry], 0.6, 0.1)).toEqual({ same: 0, total: 1 })
})

test('agreement: empty list -> 0 of 0', () => {
  expect(agreement([], 0.5, 0.1)).toEqual({ same: 0, total: 0 })
  expect(agreement(undefined)).toEqual({ same: 0, total: 0 })
})

test('then sharpness', () => {
  expect(names(rank([s(1, 0, 0.3, 10, 'a'), s(1, 0, 0.3, 50, 'b')]))).toEqual(['b', 'a'])
})

test('no faces in all photos: sharpness decides', () => {
  const photos = [10, 70, 30].map((w, i) => ({ name: 'p' + i, score: photoScore([], w) }))
  expect(names(rank(photos))).toEqual(['p1', 'p2', 'p0'])
})

test('order is stable for equal scores and input is not mutated', () => {
  const input = [s(1, 0, 0.3, 5, 'a'), s(1, 0, 0.3, 5, 'b'), s(1, 0, 0.3, 5, 'c')]
  expect(names(rank(input))).toEqual(['a', 'b', 'c'])
  expect(names(input)).toEqual(['a', 'b', 'c'])
})

test('comparison is a valid ordering (transitive with smile steps)', () => {
  const list: PhotoScore[] = []
  for (let i = 0; i < 30; i++) list.push({ count: 1, closed: 0, smile: i * 0.017, sharp: (i * 7) % 11 })
  for (const a of list) for (const b of list) for (const c of list) {
    if (compareScores(a, b) <= 0 && compareScores(b, c) <= 0) expect(compareScores(a, c) <= 0).toBe(true)
  }
})

test('reason names the deciding criterion', () => {
  const check = (best: Named, other: Named, expected: string) => expect(reason(best, [best, other])).toBe(expected)
  check(s(3, 0, 0, 1), s(2, 0, 0, 1), 'Mehr Gesichter')
  check(s(2, 0, 0, 1), s(2, 1, 0, 1), 'Alle Augen offen')
  check(s(2, 1, 0, 1), s(2, 2, 0, 1), 'Weniger geschlossene Augen')
  check(s(2, 0, 0.8, 1), s(2, 0, 0.2, 1), 'Mehr Lächeln')
  check(s(2, 0, 0.3, 100), s(2, 0, 0.3, 95), 'Etwas schärfer')
  check(s(2, 0, 0.3, 9), s(2, 0, 0.3, 1), 'Deutlich schärfer')
  check(s(0, 0, 0, 9), s(0, 0, 0, 1), 'Deutlich schärfer')
  check(s(0, 0, 0, 100), s(0, 0, 0, 95), 'Etwas schärfer')
  check(s(1, 0, 0, 100), s(2, 0, 0, 50), 'Deutlich schärfer')
  check(s(1, 0, 0.3, 1), s(0, 0, 0, 500), 'Mehr Gesichter')
  check(s(1, 0, 0.3, 1), s(1, 0, 0.3, 1), 'Gleichwertig, das erste Foto gewinnt')
  expect(reason(s(1, 0, 0, 1), [])).toBe('Nur ein Foto bewertet')
})

test('laplacianVariance: flat image is 0, checkerboard > blurred checkerboard', () => {
  const w = 32, h = 32
  expect(laplacianVariance(new Float32Array(w * h).fill(128), w, h)).toBe(0)
  const board = new Float32Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) board[y * w + x] = ((x >> 2) + (y >> 2)) % 2 ? 255 : 0
  const blur = new Float32Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let sum = 0, n = 0
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const xx = x + dx, yy = y + dy
      if (xx >= 0 && yy >= 0 && xx < w && yy < h) { sum += board[yy * w + xx]; n++ }
    }
    blur[y * w + x] = sum / n
  }
  const sharp = laplacianVariance(board, w, h)
  const soft = laplacianVariance(blur, w, h)
  expect(sharp > 0).toBe(true)
  expect(sharp > soft).toBe(true)
})

// splitCluster

const expectPartition = (input: Named[], r: { good: Named[]; bad: Named[] }) => {
  const all = [...r.good, ...r.bad]
  expect(all.length).toBe(input.length)
  for (const p of input) expect(all.filter((x) => x === p).length).toBe(1)
}

test('splitCluster: tie -> two good, rest bad', () => {
  const input = [s(2, 0, 0.3, 50, 'c'), s(2, 0, 0.3, 100, 'a'), s(2, 0, 0.32, 95, 'b')]
  const r = splitCluster(input)
  expect(r.best?.name).toBe('a')
  expect(names(r.good)).toEqual(['a', 'b'])
  expect(names(r.bad)).toEqual(['c'])
  expect(r.reason).toEqual(['Unschärfer'])
  expectPartition(input, r)
})

test('splitCluster: no faces -> exactly one good', () => {
  const input = [s(0, 0, 0, 100, 'a'), s(0, 0, 0, 100, 'b'), s(0, 0, 0, 40, 'c')]
  const r = splitCluster(input)
  expect(names(r.good)).toEqual(['a'])
  expect(names(r.bad)).toEqual(['b', 'c'])
  expect(r.reason.length).toBe(2)
  expectPartition(input, r)
})

test('splitCluster: every reason', () => {
  const best = s(2, 0, 0.6, 100, 'best')
  const input = [
    best,
    s(2, 0, 0.6, 50, 'blurry'),
    s(1, 0, 0.6, 100, 'fewer'),
    s(0, 0, 0, 900, 'none'),
    s(2, 1, 0.6, 100, 'closed'),
    s(2, 0, 0.2, 100, 'serious'),
  ]
  const r = splitCluster(input)
  expect(r.best).toBe(best)
  expect(names(r.good)).toEqual(['best'])
  const byName: Record<string, string> = {}
  r.bad.forEach((p, i) => { byName[p.name] = r.reason[i] })
  expect(byName).toEqual({
    blurry: 'Unschärfer',
    fewer: 'Weniger Gesichter',
    none: 'Weniger Gesichter',
    closed: 'Augen zu',
    serious: 'Weniger Lächeln',
  })
  expect(r.reason.length).toBe(r.bad.length)
  expectPartition(input, r)
})

test('splitCluster: bad keeps ranking order, empty input', () => {
  const input = [s(1, 0, 0.3, 10, 'x'), s(2, 0, 0.3, 100, 'a'), s(2, 1, 0.3, 100, 'y')]
  const r = splitCluster(input)
  expect(names(r.bad)).toEqual(names(rank(input)).slice(1))
  expectPartition(input, r)
  expect(splitCluster<Named>([])).toEqual({ best: null, good: [], bad: [], reason: [] })
})

test('splitCluster: works with plain scores', () => {
  const r = splitCluster([photoScore([face(0.1, 0.5, 10)], 0), photoScore([], 999)])
  expect(r.good.length).toBe(1)
  expect(r.bad.length).toBe(1)
  expect(r.reason).toEqual(['Weniger Gesichter'])
})
