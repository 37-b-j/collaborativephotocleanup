import { test, expect } from 'vitest'
import { clampScale, fitSize, clampState, zoomAt, panBy, toggleZoom, wheelFactor, shouldSwap, FITTED } from './zoom'

const view = { w: 1000, h: 800 }
const base = fitSize({ w: 4000, h: 2000 }, view) // 1000 x 500

test('fitSize fits landscape and portrait into the viewport', () => {
  expect(base).toEqual({ w: 1000, h: 500 })
  expect(fitSize({ w: 1000, h: 2000 }, view)).toEqual({ w: 400, h: 800 })
  expect(fitSize({ w: 0, h: 10 }, view)).toEqual({ w: 0, h: 0 })
})

test('clampScale keeps 1 to 8', () => {
  expect(clampScale(0.2)).toBe(1)
  expect(clampScale(20)).toBe(8)
  expect(clampScale(NaN)).toBe(1)
  expect(clampScale(2.5)).toBe(2.5)
})

test('fitted image cannot be moved', () => {
  expect(panBy(FITTED, 300, -200, base, view)).toEqual({ scale: 1, x: 0, y: 0 })
})

test('clampState keeps the position while the size is unknown (0)', () => {
  const st = { scale: 3, x: 100, y: -80 }
  expect(clampState(st, { w: 0, h: 0 }, view)).toEqual(st)
  expect(clampState(st, base, { w: 0, h: 0 })).toEqual(st)
  expect(clampState({ scale: 20, x: 100, y: -80 }, { w: 0, h: 0 }, view)).toEqual({ scale: 8, x: 100, y: -80 })
})

test('zoomed image stays inside the viewport', () => {
  const st = panBy({ scale: 2, x: 0, y: 0 }, 5000, 5000, base, view)
  // 2000 x 1000 displayed: max offset 500 / 100
  expect(st).toEqual({ scale: 2, x: 500, y: 100 })
  expect(clampState({ scale: 2, x: -9999, y: -9999 }, base, view)).toEqual({ scale: 2, x: -500, y: -100 })
})

test('zoom at pointer keeps the point under the pointer', () => {
  const st = zoomAt(FITTED, 2, 200, 100, base, view)
  // image point under pointer before: (200, 100) / 1; after: x + 200*2 must be 200
  expect(st.scale).toBe(2)
  expect(st.x + 200 * 2).toBeCloseTo(200)
  expect(st.y + 100 * 2).toBeCloseTo(100)
})

test('zoom at center keeps the offset at zero and respects limits', () => {
  expect(zoomAt(FITTED, 4, 0, 0, base, view)).toEqual({ scale: 4, x: 0, y: 0 })
  expect(zoomAt(FITTED, 50, 0, 0, base, view).scale).toBe(8)
  expect(zoomAt({ scale: 3, x: 400, y: 0 }, 1, 100, 0, base, view)).toEqual({ scale: 1, x: 0, y: 0 })
})

test('toggleZoom switches between fitted and 3x', () => {
  const z = toggleZoom(FITTED, 0, 0, base, view)
  expect(z.scale).toBe(3)
  expect(toggleZoom(z, 0, 0, base, view)).toEqual(FITTED)
})

test('wheelFactor zooms in on negative delta', () => {
  expect(wheelFactor(-100)).toBeGreaterThan(1)
  expect(wheelFactor(100)).toBeLessThan(1)
  expect(wheelFactor(100) * wheelFactor(-100)).toBeCloseTo(1)
})

test('shouldSwap only swaps in a sharper preview of the current photo', () => {
  expect(shouldSwap(2048, 1024, 5, 5)).toBe(true)
  expect(shouldSwap(4096, 2048, 5, 5)).toBe(true)
  // 2048 finishes after 4096 was already shown: keep the sharper one
  expect(shouldSwap(2048, 4096, 5, 5)).toBe(false)
  expect(shouldSwap(2048, 2048, 5, 5)).toBe(false)
  // result of a previous photo
  expect(shouldSwap(4096, 1024, 4, 5)).toBe(false)
})
