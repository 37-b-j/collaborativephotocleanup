import { test, expect, afterEach } from 'vitest'
import { getCSRFToken } from './helpers'

const g = globalThis as any
const saved = { window: g.window, document: g.document }

function setGlobals(oc: unknown, headToken?: string) {
  g.window = oc === undefined ? {} : { OC: oc }
  g.document = { head: { dataset: headToken === undefined ? {} : { requesttoken: headToken } } }
}

afterEach(() => {
  g.window = saved.window
  g.document = saved.document
})

test('uses OC.requestToken when present', () => {
  setGlobals({ requestToken: 'from-oc' }, 'from-head')
  expect(getCSRFToken()).toBe('from-oc')
})

test('falls back to data-requesttoken of head', () => {
  setGlobals(undefined, 'from-head')
  expect(getCSRFToken()).toBe('from-head')
})

test('empty string when both are missing', () => {
  setGlobals(undefined)
  expect(getCSRFToken()).toBe('')
})
