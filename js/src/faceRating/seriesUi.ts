// Pure helpers for the series screen (no DOM, no API).

import type { Stars } from './series'

/** Max photos in a series for which a right swipe may accept the series. */
export const SWIPE_MAX_PHOTOS = 6

/** Time window for the second tap when no photo has a star. */
export const CONFIRM_MS = 4000

export interface MainAction {
  /** Photos that keep their star. */
  keep: number
  /** Photos without star (marked for deletion on accept). */
  remove: number
  /** Button text. */
  label: string
  /** Text shown after the first tap while waiting for confirmation. */
  confirmLabel: string
  /** Red button. */
  danger: boolean
  /** Only the second tap within CONFIRM_MS counts. */
  needsConfirm: boolean
}

/** Number of starred photos among the given file ids. */
export function countStars(fileIds: number[], stars: Stars): number {
  let n = 0
  for (const id of fileIds) if (stars[id]) n++
  return n
}

/** Text and state of the main button for a series with `total` photos and `starred` stars. */
export function mainAction(total: number, starred: number): MainAction {
  const t = Math.max(0, Math.floor(total))
  const keep = Math.min(Math.max(0, Math.floor(starred)), t)
  const remove = t - keep
  if (t === 1) {
    return keep === 1
      ? { keep, remove, label: '1 behalten', confirmLabel: '1 behalten', danger: false, needsConfirm: false }
      : { keep, remove, label: '1 löschen', confirmLabel: 'Wirklich 1 löschen?', danger: true, needsConfirm: true }
  }
  if (keep === 0) {
    return { keep, remove, label: `Alle ${t} löschen`, confirmLabel: `Wirklich alle ${t} löschen?`, danger: true, needsConfirm: true }
  }
  if (remove === 0) {
    return { keep, remove, label: `Alle ${t} behalten`, confirmLabel: `Alle ${t} behalten`, danger: false, needsConfirm: false }
  }
  const label = `${keep} behalten · ${remove} löschen`
  return { keep, remove, label, confirmLabel: label, danger: false, needsConfirm: false }
}

/** A right swipe on the big photo may accept the series. */
export function swipeAllowed(total: number, starred: number): boolean {
  return total > 0 && total <= SWIPE_MAX_PHOTOS && starred >= 1
}

/** Stars from the ranking proposal. */
export function proposedStars(ranked: Array<{ fileId: number; proposed: boolean }>): Stars {
  const out: Stars = {}
  for (const r of ranked) out[r.fileId] = !!r.proposed
  return out
}

/** All photos with the same star value. */
export function allStars(fileIds: number[], value: boolean): Stars {
  const out: Stars = {}
  for (const id of fileIds) out[id] = value
  return out
}

/** Copy of `stars` with the star of `fileId` toggled. */
export function toggleStar(stars: Stars, fileId: number): Stars {
  return { ...stars, [fileId]: !stars[fileId] }
}
