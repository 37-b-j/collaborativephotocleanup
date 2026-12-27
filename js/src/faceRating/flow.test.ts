import { test, expect } from 'vitest'
import {
  buildQueue, counterText, mergeVotes, chunks, splitStars, snapshotVotes, undoPlan, applySnapshot, ratedCount,
  folderPhotoIds, resetIds, folderStats, runLimited,
} from './flow'

const series = [
  { id: 1, images: [{ fileId: 1 }, { fileId: 2 }] },
  { id: 2, images: [{ fileId: 3 }, { fileId: 4 }] },
  { id: 3, images: [{ fileId: 5 }, { fileId: 6 }] },
]

test('round 1: open series first, then open single photos', () => {
  const q = buildQueue(series, [10, 11, 12], { 1: 1, 2: 0, 3: -1, 11: 1 }, 1)
  expect(q).toEqual([
    { kind: 'series', id: 2 }, { kind: 'series', id: 3 },
    { kind: 'single', fileId: 10 }, { kind: 'single', fileId: 12 },
  ])
})

test('round 2: only skipped series and photos', () => {
  const q = buildQueue(series, [10, 11], { 1: 1, 2: 0, 3: -1, 4: 1, 5: 1, 6: 0, 10: -1, 11: 0 }, 2)
  expect(q).toEqual([{ kind: 'series', id: 2 }, { kind: 'single', fileId: 10 }])
})

test('counters count only items of the same kind', () => {
  const q = buildQueue(series, [10, 11], {}, 1)
  expect(counterText(q, 0)).toBe('Serie 1 / 3')
  expect(counterText(q, 2)).toBe('Serie 3 / 3')
  expect(counterText(q, 3)).toBe('Foto 1 / 2')
  expect(counterText(q, 4)).toBe('Foto 2 / 2')
  expect(counterText(q, 9)).toBe('')
})

test('server wins over local votes, -1 stays local', () => {
  const m = mergeVotes({ 1: 1, 2: 0, 3: -1, 4: 1 }, [{ fileId: 4, vote: 0 }, { fileId: 5, vote: 1 }])
  expect(m).toEqual({ 3: -1, 4: 0, 5: 1 })
})

test('failed server fetch keeps local votes', () => {
  expect(mergeVotes({ 1: 1, 3: -1 }, null)).toEqual({ 1: 1, 3: -1 })
})

test('chunks of at most 200', () => {
  const ids = Array.from({ length: 450 }, (_, i) => i)
  expect(chunks(ids).map((c) => c.length)).toEqual([200, 200, 50])
  expect(chunks([])).toEqual([])
})

test('split stars into keep and delete', () => {
  expect(splitStars([1, 2, 3], { 1: true, 3: false })).toEqual({ keep: [1], del: [2, 3] })
})

test('undo restores 1, 0, -1 and no vote', () => {
  const prev = snapshotVotes([1, 2, 3, 4], { 1: 1, 2: 0, 3: -1 })
  expect(undoPlan(prev)).toEqual({ keep: [1], del: [2], remove: [3, 4] })
  const now = { 1: 0, 2: 1, 3: 1, 4: 0, 9: 1 }
  expect(applySnapshot(now, prev)).toEqual({ 1: 1, 2: 0, 3: -1, 9: 1 })
})

test('folder photo ids: photos plus cluster images, no duplicates', () => {
  expect(folderPhotoIds([{ fileId: 1 }, { fileId: 7 }], series).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7])
})

test('reset ids: only folder photos with vote 0 or 1, never votes of other photos', () => {
  const votes = { 1: 1, 2: 0, 3: -1, 100: 1, 101: 0, 102: -1 }
  const ids = resetIds([1, 2, 3, 4, 2], votes)
  expect(ids.sort((a, b) => a - b)).toEqual([1, 2])
  for (const foreign of [100, 101, 102]) expect(ids).not.toContain(foreign)
  expect(resetIds([], votes)).toEqual([])
})

test('stats count only photos of the folder', () => {
  expect(folderStats([1, 2, 3, 4], { 1: 1, 2: 0, 3: -1, 100: 1, 101: 0, 102: -1 })).toEqual({ keep: 1, delete: 1, skip: 1 })
})

test('runLimited: at most 5 at a time, returns only successes', async () => {
  let running = 0
  let peak = 0
  const ok = await runLimited([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], 5, async (id) => {
    running++
    peak = Math.max(peak, running)
    await new Promise((r) => setTimeout(r, 1))
    running--
    if (id % 4 === 0) throw new Error('fail')
  })
  expect(peak).toBe(5)
  expect(ok.sort((a, b) => a - b)).toEqual([1, 2, 3, 5, 6, 7, 9, 10, 11])
})

test('rated count', () => {
  expect(ratedCount([{ fileId: 1 }, { fileId: 2 }], new Map([[1, null]]))).toBe(1)
})
