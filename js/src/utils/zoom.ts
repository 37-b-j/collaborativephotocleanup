/**
 * Pure zoom and pan math for the photo viewer.
 * The image is fitted ("contain") into the viewport and centered.
 * State: scale (1 = fitted) and offset x/y in px relative to the centered position,
 * applied as `translate(x, y) scale(scale)` with transform-origin at the center.
 */
export const MIN_SCALE = 1
export const MAX_SCALE = 8

export interface Size { w: number; h: number }
export interface ZoomState { scale: number; x: number; y: number }

export const FITTED: ZoomState = { scale: 1, x: 0, y: 0 }

export function clampScale(s: number): number {
  if (!Number.isFinite(s)) return MIN_SCALE
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, s))
}

/** Size of the image fitted into the viewport (never upscaled beyond the viewport). */
export function fitSize(natural: Size, view: Size): Size {
  if (natural.w <= 0 || natural.h <= 0 || view.w <= 0 || view.h <= 0) return { w: 0, h: 0 }
  const f = Math.min(view.w / natural.w, view.h / natural.h)
  return { w: natural.w * f, h: natural.h * f }
}

function clampAxis(offset: number, size: number, viewSize: number): number {
  const max = Math.max(0, (size - viewSize) / 2)
  if (max === 0) return 0
  return Math.min(max, Math.max(-max, offset))
}

/** Keep the scale in range and the image inside the viewport (it can never vanish). */
export function clampState(st: ZoomState, base: Size, view: Size): ZoomState {
  const scale = clampScale(st.scale)
  // Unknown size (photo still loading, viewport not measured): keep the offset.
  if (base.w <= 0 || base.h <= 0 || view.w <= 0 || view.h <= 0) return { scale, x: st.x, y: st.y }
  return {
    scale,
    x: clampAxis(st.x, base.w * scale, view.w),
    y: clampAxis(st.y, base.h * scale, view.h),
  }
}

/**
 * Zoom to `newScale` keeping the point under (px, py) fixed.
 * px/py are relative to the viewport center.
 */
export function zoomAt(st: ZoomState, newScale: number, px: number, py: number, base: Size, view: Size): ZoomState {
  const ns = clampScale(newScale)
  const f = ns / st.scale
  return clampState({ scale: ns, x: px - (px - st.x) * f, y: py - (py - st.y) * f }, base, view)
}

/** Move by dx/dy, clamped. */
export function panBy(st: ZoomState, dx: number, dy: number, base: Size, view: Size): ZoomState {
  return clampState({ scale: st.scale, x: st.x + dx, y: st.y + dy }, base, view)
}

/** Double click/tap: fitted -> 3x at the point, zoomed -> fitted. */
export function toggleZoom(st: ZoomState, px: number, py: number, base: Size, view: Size): ZoomState {
  if (st.scale > 1.01) return { ...FITTED }
  return zoomAt(st, 3, px, py, base, view)
}

/** Mouse wheel delta to zoom factor (smooth, symmetric). */
export function wheelFactor(deltaY: number): number {
  return Math.exp(-deltaY * 0.0015)
}

/** A loaded preview may replace the shown one only for the current photo and only if it is sharper. */
export function shouldSwap(size: number, shown: number, token: number, current: number): boolean {
  return token === current && size > shown
}
