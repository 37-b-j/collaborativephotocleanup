import { test, expect } from 'vitest'
import { buildSections, type SectionCluster, type Votes } from './sections'
import type { PhotoScore } from './score'

const sc = (count: number, closed: number, smile: number, sharp: number): PhotoScore => ({ count, closed, smile, sharp })
const cluster = (id: number, ids: number[], favorite = ids[0]): SectionCluster =>
  ({ id, images: ids.map((fileId) => ({ fileId })), favorite: { fileId: favorite }, favorites: [favorite] })

// 1 best, 2 eyes closed, 3 fewer faces
const scores = new Map<number, PhotoScore | null>([
  [1, sc(2, 0, 0.5, 100)],
  [2, sc(2, 1, 0.5, 100)],
  [3, sc(1, 0, 0.5, 100)],
])

function allOpenOnce(res: ReturnType<typeof buildSections>, open: number[]) {
  const all = [...res.good, ...res.bad.map((b) => b.fileId), ...res.single]
  expect(all.slice().sort((a, b) => a - b)).toEqual(open.slice().sort((a, b) => a - b))
  expect(new Set(all).size).toBe(all.length)
}

test('splits a rated series into good and bad with best and reason', () => {
  const res = buildSections([cluster(7, [3, 2, 1])], scores, {}, 0.1, [1, 2, 3])
  expect(res.good).toEqual([1])
  expect(res.bad).toEqual([
    { fileId: 2, bestId: 1, reason: 'Augen zu' },
    { fileId: 3, bestId: 1, reason: 'Weniger Gesichter' },
  ])
  expect(res.picks.get(7)).toEqual({ bestId: 1, goodIds: [1], rated: true })
  allOpenOnce(res, [1, 2, 3])
})

test('deleted favorite: next best becomes good', () => {
  const res = buildSections([cluster(7, [1, 2, 3])], scores, { 1: 0 }, 0.1)
  expect(res.good).toEqual([2])
  expect(res.bad).toEqual([{ fileId: 3, bestId: 2, reason: 'Weniger Gesichter' }])
})

test('all but one deleted: the last one is good', () => {
  const res = buildSections([cluster(7, [1, 2, 3])], scores, { 1: 0, 3: 0 }, 0.1)
  expect(res.good).toEqual([2])
  expect(res.bad).toEqual([])
})

test('photos without score are good, never bad', () => {
  const s = new Map(scores)
  s.set(4, null)
  const res = buildSections([cluster(7, [1, 2, 3, 4, 5])], s, {}, 0.1)
  expect(res.good).toEqual([1, 4, 5])
  expect(res.bad.map((b) => b.fileId)).toEqual([2, 3])
})

test('no photo rated: server favorites and the rest are good', () => {
  const res = buildSections([cluster(7, [10, 11, 12], 11)], new Map(), {}, 0.1)
  expect(res.good).toEqual([10, 11, 12])
  expect(res.bad).toEqual([])
  expect(res.picks.get(7)?.bestId).toBe(11)
})

test('already kept photo appears nowhere but still wins the comparison', () => {
  const votes: Votes = { 1: 1 }
  const res = buildSections([cluster(7, [1, 2, 3])], scores, votes, 0.1)
  expect(res.good).toEqual([])
  expect(res.bad.map((b) => b.fileId)).toEqual([2, 3])
  expect(res.bad.every((b) => b.bestId === 1)).toBe(true)
  allOpenOnce(res, [2, 3])
})

test('skipped photos stay open and are listed again', () => {
  const res = buildSections([cluster(7, [1, 2, 3])], scores, { 2: -1, 9: -1 }, 0.1, [1, 2, 3, 9])
  expect(res.bad.map((b) => b.fileId)).toContain(2)
  expect(res.single).toEqual([9])
})

test('single photos are all folder photos outside any series', () => {
  const votes: Votes = { 21: 1, 22: 0 }
  const res = buildSections([cluster(7, [1, 2, 3])], scores, votes, 0.1, [20, 1, 21, 2, 22, 3, 23])
  expect(res.single).toEqual([20, 23])
})

test('every open photo is in exactly one list', () => {
  const s = new Map(scores)
  s.set(5, sc(0, 0, 0, 50))
  s.set(6, sc(0, 0, 0, 10))
  const clusters = [cluster(1, [1, 2, 3, 4]), cluster(2, [5, 6]), cluster(3, [7, 8])]
  const votes: Votes = { 3: 1, 6: -1, 8: 0 }
  const folder = [1, 2, 3, 4, 5, 6, 7, 8, 30, 31]
  const res = buildSections(clusters, s, votes, 0.1, folder)
  allOpenOnce(res, folder.filter((id) => votes[id] === undefined || votes[id] === -1))
  expect(res.good).toContain(7)
})
