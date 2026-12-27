// Rating settings stored in localStorage, always within limits.

export const BLINK_LIMIT_KEY = 'photocleanup_blink_limit'
export const SHARP_TOLERANCE_KEY = 'photocleanup_sharp_tolerance'

export const BLINK_LIMIT = { min: 0.2, max: 0.9, step: 0.05, default: 0.5 }
/** Sharpness tolerance in percent. */
export const SHARP_TOLERANCE = { min: 0, max: 60, step: 5, default: 10 }

function readNumber(key: string, min: number, max: number, fallback: number): number {
  try {
    const raw = localStorage.getItem(key)
    if (raw === null || raw.trim() === '') return fallback
    const value = Number(raw)
    if (!Number.isFinite(value) || value < min || value > max) return fallback
    return value
  } catch {
    return fallback
  }
}

function writeNumber(key: string, value: number, min: number, max: number, fallback: number): number {
  const v = Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback
  try {
    localStorage.setItem(key, String(v))
  } catch {
    // Storage not available: the value is used for this session only.
  }
  return v
}

/** A face counts as "eyes closed" if blink is above this value. */
export function getBlinkLimit(): number {
  return readNumber(BLINK_LIMIT_KEY, BLINK_LIMIT.min, BLINK_LIMIT.max, BLINK_LIMIT.default)
}

export function setBlinkLimit(value: number): number {
  return writeNumber(BLINK_LIMIT_KEY, value, BLINK_LIMIT.min, BLINK_LIMIT.max, BLINK_LIMIT.default)
}

/** Sharpness tolerance in percent (0 to 60). */
export function getSharpTolerancePercent(): number {
  return readNumber(SHARP_TOLERANCE_KEY, SHARP_TOLERANCE.min, SHARP_TOLERANCE.max, SHARP_TOLERANCE.default)
}

export function setSharpTolerancePercent(value: number): number {
  return writeNumber(SHARP_TOLERANCE_KEY, value, SHARP_TOLERANCE.min, SHARP_TOLERANCE.max, SHARP_TOLERANCE.default)
}

/** Sharpness tolerance as fraction (0 to 0.6), as used by score.ts. */
export function getSharpTolerance(): number {
  return getSharpTolerancePercent() / 100
}
