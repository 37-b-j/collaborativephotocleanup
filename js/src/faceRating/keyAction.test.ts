import { test, expect } from 'vitest'
import { keyAction, type KeyState } from './seriesUi'

const base: KeyState = {
  focus: 'none', mod: false, zoomOpen: false, gridOpen: false, busy: false, single: false, count: 5, canUndo: true,
}
const s = (o: Partial<KeyState> = {}): KeyState => ({ ...base, ...o })

test('arrows, star, main, zoom, undo on the series screen', () => {
  expect(keyAction('ArrowLeft', s())).toBe('prev')
  expect(keyAction('ArrowRight', s())).toBe('next')
  expect(keyAction(' ', s())).toBe('star')
  expect(keyAction('s', s())).toBe('star')
  expect(keyAction('S', s())).toBe('star')
  expect(keyAction('Enter', s())).toBe('main')
  expect(keyAction('f', s())).toBe('zoom')
  expect(keyAction('z', s())).toBe('undo')
  expect(keyAction('x', s())).toBeNull()
})

test('input field has focus: every key ignored', () => {
  for (const k of ['ArrowLeft', ' ', 's', 'Enter', 'f', 'z', 'Escape']) {
    expect(keyAction(k, s({ focus: 'input' }))).toBeNull()
  }
})

test('button has focus: Enter and Space are not fired twice, other keys work', () => {
  expect(keyAction('Enter', s({ focus: 'button' }))).toBeNull()
  expect(keyAction(' ', s({ focus: 'button' }))).toBeNull()
  expect(keyAction('s', s({ focus: 'button' }))).toBe('star')
  expect(keyAction('ArrowRight', s({ focus: 'button' }))).toBe('next')
})

test('viewer open: the series screen ignores keys', () => {
  for (const k of ['ArrowLeft', ' ', 'Enter', 'f', 'Escape', 'z']) {
    expect(keyAction(k, s({ zoomOpen: true }))).toBeNull()
  }
})

test('busy: no star, main button or undo, navigation still works', () => {
  expect(keyAction(' ', s({ busy: true }))).toBeNull()
  expect(keyAction('Enter', s({ busy: true }))).toBeNull()
  expect(keyAction('z', s({ busy: true }))).toBeNull()
  expect(keyAction('ArrowRight', s({ busy: true }))).toBe('next')
  expect(keyAction('f', s({ busy: true }))).toBe('zoom')
})

test('grid open: Escape closes it, arrows and star ignored', () => {
  expect(keyAction('Escape', s({ gridOpen: true }))).toBe('closeGrid')
  expect(keyAction('Escape', s())).toBeNull()
  expect(keyAction('ArrowLeft', s({ gridOpen: true }))).toBeNull()
  expect(keyAction(' ', s({ gridOpen: true }))).toBeNull()
})

test('modifiers, single photo, no undo, empty', () => {
  expect(keyAction('s', s({ mod: true }))).toBeNull()
  expect(keyAction(' ', s({ single: true, count: 1 }))).toBeNull()
  expect(keyAction('Enter', s({ single: true, count: 1 }))).toBeNull()
  expect(keyAction('ArrowRight', s({ count: 1 }))).toBeNull()
  expect(keyAction('z', s({ canUndo: false }))).toBeNull()
  expect(keyAction('f', s({ count: 0 }))).toBeNull()
})
