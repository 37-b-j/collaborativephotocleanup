import { test, expect } from 'vitest'
import {
  countStars, mainAction, swipeAllowed, proposedStars, allStars, toggleStar, SWIPE_MAX_PHOTOS,
} from './seriesUi'

test('no stars: delete all, red, needs confirmation', () => {
  const a = mainAction(5, 0)
  expect(a.label).toBe('Alle 5 löschen')
  expect(a.danger).toBe(true)
  expect(a.needsConfirm).toBe(true)
  expect(a.confirmLabel).toBe('Wirklich alle 5 löschen?')
  expect(a.keep).toBe(0)
  expect(a.remove).toBe(5)
  expect(swipeAllowed(5, 0)).toBe(false)
})

test('all stars: keep all', () => {
  const a = mainAction(5, 5)
  expect(a.label).toBe('Alle 5 behalten')
  expect(a.danger).toBe(false)
  expect(a.needsConfirm).toBe(false)
  expect(swipeAllowed(5, 5)).toBe(true)
})

test('mixed: counts in label', () => {
  const a = mainAction(5, 2)
  expect(a.label).toBe('2 behalten · 3 löschen')
  expect(a.keep).toBe(2)
  expect(a.remove).toBe(3)
  expect(a.needsConfirm).toBe(false)
  expect(swipeAllowed(5, 2)).toBe(true)
})

test('one photo', () => {
  expect(mainAction(1, 1).label).toBe('1 behalten')
  expect(mainAction(1, 1).needsConfirm).toBe(false)
  const d = mainAction(1, 0)
  expect(d.label).toBe('1 löschen')
  expect(d.danger).toBe(true)
  expect(d.needsConfirm).toBe(true)
  expect(swipeAllowed(1, 1)).toBe(true)
  expect(swipeAllowed(1, 0)).toBe(false)
})

test('seven photos: no swipe, button still works', () => {
  expect(SWIPE_MAX_PHOTOS).toBe(6)
  expect(swipeAllowed(6, 1)).toBe(true)
  expect(swipeAllowed(7, 1)).toBe(false)
  expect(swipeAllowed(7, 7)).toBe(false)
  expect(mainAction(7, 3).label).toBe('3 behalten · 4 löschen')
  expect(mainAction(7, 7).label).toBe('Alle 7 behalten')
})

test('star count is clamped', () => {
  expect(mainAction(3, 9).label).toBe('Alle 3 behalten')
  expect(mainAction(3, -1).label).toBe('Alle 3 löschen')
  expect(swipeAllowed(0, 0)).toBe(false)
})

test('star helpers return new objects', () => {
  const s = { 1: true, 2: false }
  expect(countStars([1, 2, 3], s)).toBe(1)
  const t = toggleStar(s, 2)
  expect(t).toEqual({ 1: true, 2: true })
  expect(s[2]).toBe(false)
  expect(allStars([1, 2], false)).toEqual({ 1: false, 2: false })
  expect(proposedStars([{ fileId: 4, proposed: true }, { fileId: 5, proposed: false }])).toEqual({ 4: true, 5: false })
})
