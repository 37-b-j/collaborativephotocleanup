import { test, expect } from 'vitest'
import type { PhotoScore } from './score'
import {
  hamming, nearSameGroups, rankSeries, tiedScores, initialStars, isOpenSeries, votesForStars,
  NEAR_SAME, type SeriesImage,
} from './series'

const sc = (count: number, closed: number, smile: number, sharp: number, whole = sharp): PhotoScore =>
  ({ count, closed, smile, sharp, whole })
const Z = '0'.repeat(64)
// Hash with the lowest `bits` bits set (bits <= 64 * 4).
function hashWith(bits: number): string {
  const full = Math.floor(bits / 4)
  const rest = bits % 4
  const tail = 'f'.repeat(full)
  const mid = rest ? ((1 << rest) - 1).toString(16) : ''
  return (Z + mid + tail).slice(-64)
}
const img = (fileId: number, phash: string | null = Z): SeriesImage => ({ fileId, phash })

test('hamming counts differing bits of hex hashes', () => {
  expect(hamming(Z, Z)).toBe(0)
  expect(hamming(Z, hashWith(12))).toBe(12)
  expect(hamming('ff', '0f')).toBe(4)
  expect(hamming('AB', 'ab')).toBe(0)
})

test('hamming gives Infinity for invalid or different length hashes', () => {
  expect(hamming(Z, Z.slice(1))).toBe(Infinity)
  expect(hamming('zz', '00')).toBe(Infinity)
  expect(hamming('', '')).toBe(Infinity)
  expect(hamming(null, Z)).toBe(Infinity)
  expect(hamming(Z, undefined)).toBe(Infinity)
})

test('nearSameGroups joins up to NEAR_SAME bits, transitively (A~B~C)', () => {
  const a = img(1, Z)
  const b = img(2, hashWith(NEAR_SAME))
  const c = img(3, hashWith(2 * NEAR_SAME))
  const d = img(4, 'f'.repeat(64))
  expect(hamming(a.phash, c.phash)).toBeGreaterThan(NEAR_SAME)
  const groups = nearSameGroups([a, b, c, d])
  expect(groups.map((g) => g.map((x) => x.fileId))).toEqual([[1, 2, 3], [4]])
  expect(nearSameGroups([img(1, Z), img(2, hashWith(NEAR_SAME + 1))]).length).toBe(2)
  expect(nearSameGroups([img(1, null), img(2, null)]).length).toBe(2)
})

test('two nearly same photos from behind, 1 and 0 faces: never "weniger Gesichter"', () => {
  const images = [img(1, Z), img(2, hashWith(3))]
  for (const [f1, f2] of [[1, 0], [0, 1]]) {
    const scores = new Map<number, PhotoScore | null>([
      [1, f1 ? sc(1, 0, 0.3, 50, 80) : sc(0, 0, 0, 80, 80)],
      [2, f2 ? sc(1, 0, 0.3, 50, 79) : sc(0, 0, 0, 79, 79)],
    ])
    const before = JSON.stringify([...scores])
    const r = rankSeries(images, scores, 0.1)
    expect(r.map((x) => x.reason)).not.toContain('weniger Gesichter')
    expect(r[0]).toMatchObject({ fileId: 1, rank: 1, reason: 'bestes Foto', proposed: true })
    expect(r[1]).toMatchObject({ fileId: 2, rank: 2, reason: 'praktisch gleich', proposed: true })
    expect(JSON.stringify([...scores])).toBe(before)
  }
})

test('tie uses whole image sharpness in the whole series and the group smile', () => {
  const images = [img(1, Z), img(2, hashWith(3)), img(3, 'f'.repeat(64))]
  const scores = new Map<number, PhotoScore | null>([
    [1, sc(1, 1, 0.6, 200, 40)],
    [2, sc(0, 0, 0, 90, 90)],
    [3, sc(1, 0, 0.6, 10, 60)],
  ])
  const t = tiedScores(images, scores)
  expect(t.get(1)).toMatchObject({ count: 1, closed: 1, sharp: 40 })
  expect(t.get(2)).toMatchObject({ count: 1, closed: 0, smile: 0.6, sharp: 90 })
  expect(t.get(3)).toMatchObject({ count: 1, sharp: 60 })
  expect(scores.get(2)).toEqual(sc(0, 0, 0, 90, 90))
  const r = rankSeries(images, scores, 0.1)
  expect(r.map((x) => x.fileId)).toEqual([2, 3, 1])
  expect(r.map((x) => x.reason)).toEqual(['bestes Foto', 'unschärfer', 'unschärfer'])
})

test('tie takes the highest count of the group without whole image mode', () => {
  const images = [img(1, Z), img(2, hashWith(5))]
  const scores = new Map<number, PhotoScore | null>([[1, sc(2, 0, 0.5, 50)], [2, sc(3, 0, 0.5, 50)]])
  const t = tiedScores(images, scores)
  expect(t.get(1)?.count).toBe(3)
  expect(t.get(1)?.sharp).toBe(50)
  expect(rankSeries(images, scores).map((x) => x.reason)).toEqual(['bestes Foto', 'praktisch gleich'])
})

test('a real difference in face count stays', () => {
  const images = [img(1, Z), img(2, 'f'.repeat(64))]
  const scores = new Map<number, PhotoScore | null>([[1, sc(1, 0, 0.5, 50)], [2, sc(2, 0, 0.5, 50)]])
  const r = rankSeries(images, scores, 0.1)
  expect(r.map((x) => x.fileId)).toEqual([2, 1])
  expect(r[1]).toMatchObject({ reason: 'weniger Gesichter', proposed: false })
})

test('three photos A~B~C share one tie group', () => {
  const images = [img(1, Z), img(2, hashWith(10)), img(3, hashWith(20))]
  const scores = new Map<number, PhotoScore | null>([
    [1, sc(2, 0, 0.5, 50)], [2, sc(1, 0, 0.5, 50)], [3, sc(1, 0, 0.5, 50)],
  ])
  const r = rankSeries(images, scores, 0.1)
  expect(r.map((x) => x.reason)).toEqual(['bestes Foto', 'praktisch gleich', 'praktisch gleich'])
  expect(r.every((x) => x.proposed)).toBe(true)
})

test('reasons follow the first lost criterion', () => {
  const images = [1, 2, 3, 4].map((id) => img(id, null))
  const scores = new Map<number, PhotoScore | null>([
    [1, sc(1, 0, 0.8, 100)], [2, sc(1, 0, 0.8, 50)], [3, sc(1, 1, 0.8, 100)], [4, sc(1, 0, 0.2, 100)],
  ])
  const r = rankSeries(images, scores, 0.1)
  expect(r.map((x) => [x.fileId, x.reason])).toEqual([
    [1, 'bestes Foto'], [4, 'weniger Lächeln'], [3, 'Augen zu'], [2, 'unschärfer'],
  ])
  expect(r.map((x) => x.rank)).toEqual([1, 2, 3, 4])
})

test('unrated photos come last and are always proposed', () => {
  const images = [img(1), img(2), img(3)]
  const scores = new Map<number, PhotoScore | null>([[1, null], [2, sc(1, 0, 0.5, 50)], [3, sc(1, 1, 0.5, 50)]])
  const r = rankSeries(images, scores, 0.1)
  expect(r.map((x) => x.fileId)).toEqual([2, 3, 1])
  expect(r[2]).toEqual({ fileId: 1, rank: 3, reason: 'nicht bewertet', proposed: true })
  expect(r[1].proposed).toBe(false)
})

test('without any rating the API order is kept and all are proposed', () => {
  const images = [img(5), img(3), img(9)]
  const r = rankSeries(images, new Map([[3, null]]), 0.1)
  expect(r.map((x) => x.fileId)).toEqual([5, 3, 9])
  expect(r.every((x) => x.proposed && x.reason === 'nicht bewertet')).toBe(true)
})

test('votes take precedence over the proposal', () => {
  const ranked = [
    { fileId: 1, rank: 1, reason: 'bestes Foto', proposed: true },
    { fileId: 2, rank: 2, reason: 'Augen zu', proposed: false },
    { fileId: 3, rank: 3, reason: 'Augen zu', proposed: false },
    { fileId: 4, rank: 4, reason: 'nicht bewertet', proposed: true },
  ]
  expect(initialStars(ranked, { 1: 0, 2: 1, 3: -1 })).toEqual({ 1: false, 2: true, 3: false, 4: true })
})

test('isOpenSeries: open if one photo has no vote or was skipped', () => {
  const images = [img(1), img(2)]
  expect(isOpenSeries(images, { 1: 1, 2: 0 })).toBe(false)
  expect(isOpenSeries(images, { 1: 1 })).toBe(true)
  expect(isOpenSeries(images, { 1: 1, 2: -1 })).toBe(true)
})

test('votesForStars with all and no stars', () => {
  const images = [img(1), img(2), img(3)]
  expect(votesForStars(images, { 1: true, 2: true, 3: true }).map((v) => v.vote)).toEqual([1, 1, 1])
  expect(votesForStars(images, {})).toEqual([{ fileId: 1, vote: 0 }, { fileId: 2, vote: 0 }, { fileId: 3, vote: 0 }])
  expect(votesForStars(images, { 2: true })).toEqual([{ fileId: 1, vote: 0 }, { fileId: 2, vote: 1 }, { fileId: 3, vote: 0 }])
})
