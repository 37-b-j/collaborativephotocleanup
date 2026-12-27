<template>
  <Teleport to="body">
    <div class="pz-root" role="dialog" aria-modal="true" aria-label="Großbild">
      <div
        ref="stage"
        class="pz-stage"
        @pointerdown="onDown"
        @pointermove="onMove"
        @pointerup="onUp"
        @pointercancel="onCancel"
        @wheel.prevent="onWheel"
      >
        <img
          v-if="src"
          class="pz-img"
          :src="src"
          :alt="photo ? photo.name : ''"
          :style="imgStyle"
          draggable="false"
          @load="onImgLoad"
        />
      </div>

      <div class="pz-top">
        <span class="pz-info">
          <span v-if="caption">{{ caption }}</span>
          <span v-if="!single && photos.length > 1" class="pz-count">{{ index + 1 }} / {{ photos.length }}</span>
        </span>
        <button
          v-if="!single && photo"
          type="button"
          class="pz-btn pz-star"
          :class="{ on: starred }"
          :aria-pressed="starred ? 'true' : 'false'"
          :aria-label="starred ? 'Stern entfernen' : 'Stern setzen (behalten)'"
          :disabled="starDisabled"
          @click="emit('toggle', photo.fileId)"
        >{{ starred ? '★' : '☆' }}</button>
        <button type="button" class="pz-btn pz-close" aria-label="Schließen" @click="close">×</button>
      </div>

      <template v-if="!single && photos.length > 1">
        <button type="button" class="pz-btn pz-nav pz-prev" aria-label="Voriges Foto" @click="go(-1)">‹</button>
        <button type="button" class="pz-btn pz-nav pz-next" aria-label="Nächstes Foto" @click="go(1)">›</button>
      </template>

      <div class="pz-bottom">
        <button type="button" class="pz-btn" aria-label="Verkleinern" @click="zoomBy(1 / 1.5)">−</button>
        <button type="button" class="pz-btn pz-fit" @click="fit">Einpassen</button>
        <button type="button" class="pz-btn" aria-label="Vergrößern" @click="zoomBy(1.5)">+</button>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted, onBeforeUnmount } from "vue"
import { previewUrl } from "@/utils/previewUrl"
import {
  FITTED, fitSize, clampState, zoomAt, panBy, toggleZoom, wheelFactor, shouldSwap,
  type Size, type ZoomState,
} from "@/utils/zoom"

const props = withDefaults(defineProps<{
  photos: Array<{ fileId: number; name: string }>
  index: number
  /** Rank and reason line of the current photo. */
  caption?: string
  starred?: boolean
  starDisabled?: boolean
  single?: boolean
}>(), { caption: "", starred: false, starDisabled: false, single: false })

const emit = defineEmits<{
  (e: "update:index", index: number): void
  (e: "toggle", fileId: number): void
  (e: "close"): void
}>()

const SWIPE_THRESHOLD = 80
const DOUBLE_TAP_MS = 300

const stage = ref<HTMLElement | null>(null)
const view = ref<Size>({ w: 0, h: 0 })
const natural = ref<Size>({ w: 0, h: 0 })
const state = ref<ZoomState>({ ...FITTED })
const src = ref("")
// Largest preview size shown for the current photo.
let level = 0
let loadToken = 0

const photo = computed(() => props.photos[props.index] ?? null)
const base = computed(() => fitSize(natural.value, view.value))
const imgStyle = computed(() => {
  const b = base.value
  const s = state.value
  if (!b.w) return { visibility: "hidden" as const }
  return {
    width: b.w + "px",
    height: b.h + "px",
    left: (view.value.w - b.w) / 2 + "px",
    top: (view.value.h - b.h) / 2 + "px",
    transform: `translate(${s.x}px, ${s.y}px) scale(${s.scale})`,
  }
})

function measure() {
  const el = stage.value
  if (!el) return
  view.value = { w: el.clientWidth, h: el.clientHeight }
  if (base.value.w > 0 && view.value.w > 0) state.value = clampState(state.value, base.value, view.value)
}

function onImgLoad(e: Event) {
  const img = e.target as HTMLImageElement
  // Keep the view: state is relative to the fitted size, which keeps its aspect ratio.
  if (img.naturalWidth && img.naturalHeight) {
    const r = img.naturalWidth / img.naturalHeight
    const cur = natural.value
    if (!cur.w || Math.abs(cur.w / cur.h - r) > 0.01) natural.value = { w: img.naturalWidth, h: img.naturalHeight }
  }
}

// Preload a bigger preview and swap it in; a load error keeps the current image.
// Size actually shown for the current photo; a late smaller preview never replaces a sharper one.
let shown = 0
let tried2048 = false
function fetchPreview(size: number) {
  const p = photo.value
  if (!p) return
  if (size === 2048) tried2048 = true
  const token = loadToken
  const url = previewUrl(p.fileId, size, size)
  const img = new Image()
  img.onload = () => {
    if (shouldSwap(size, shown, token, loadToken)) {
      src.value = url
      shown = size
    }
  }
  img.onerror = () => {
    // Keep the image that is already shown; if 4096 failed, fall back to 2048 when not yet shown.
    if (size === 4096 && token === loadToken && !tried2048 && shown < 2048) fetchPreview(2048)
  }
  img.src = url
}

function upgrade(size: number) {
  if (!photo.value || level >= size) return
  level = size
  fetchPreview(size)
}

function loadPhoto() {
  const p = photo.value
  loadToken++
  level = 0
  shown = 0
  tried2048 = false
  natural.value = { w: 0, h: 0 }
  if (!p) { src.value = ""; return }
  src.value = previewUrl(p.fileId, 1024, 1024)
  level = 1024
  shown = 1024
  // Already zoomed in: go straight to 4096 and skip 2048.
  if (state.value.scale > 2) upgrade(4096)
  else upgrade(2048)
}

// Zoom and position are kept when switching photos (compare the same face).
watch(() => photo.value?.fileId, loadPhoto)
watch(() => state.value.scale, (s) => { if (s > 2) upgrade(4096) })
// Clamp only with known sizes: while loading, natural is 0/0 and base 0/0 (would reset x/y).
// After a photo with another aspect ratio has loaded, base changes and this clamps once.
watch(base, () => {
  if (base.value.w > 0 && view.value.w > 0) state.value = clampState(state.value, base.value, view.value)
})

function center(clientX: number, clientY: number) {
  const r = stage.value!.getBoundingClientRect()
  return { x: clientX - r.left - r.width / 2, y: clientY - r.top - r.height / 2 }
}

function zoomBy(f: number) {
  state.value = zoomAt(state.value, state.value.scale * f, 0, 0, base.value, view.value)
}

function fit() { state.value = { ...FITTED } }

function go(step: number) {
  const n = props.photos.length
  if (props.single || n < 2) return
  emit("update:index", (props.index + step + n) % n)
}

// Pointer handling: one pointer pans (or swipes at zoom 1), two pointers pinch.
const pointers = new Map<number, { x: number; y: number }>()
let downX = 0
let downY = 0
let downTime = 0
let moved = false
let pinch: { dist: number; scale: number } | null = null
let lastTap = { t: 0, x: 0, y: 0 }

function dist() {
  const [a, b] = [...pointers.values()]
  return Math.hypot(a.x - b.x, a.y - b.y)
}

function onDown(e: PointerEvent) {
  stage.value?.setPointerCapture?.(e.pointerId)
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  if (pointers.size === 1) {
    downX = e.clientX
    downY = e.clientY
    downTime = Date.now()
    moved = false
    pinch = null
  } else if (pointers.size === 2) {
    moved = true
    pinch = { dist: dist(), scale: state.value.scale }
  }
}

function onMove(e: PointerEvent) {
  const prev = pointers.get(e.pointerId)
  if (!prev) return
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  if (pinch && pointers.size === 2) {
    const [a, b] = [...pointers.values()]
    const m = center((a.x + b.x) / 2, (a.y + b.y) / 2)
    state.value = zoomAt(state.value, pinch.scale * (dist() / pinch.dist), m.x, m.y, base.value, view.value)
    return
  }
  if (Math.abs(e.clientX - downX) > 8 || Math.abs(e.clientY - downY) > 8) moved = true
  if (state.value.scale > 1) {
    state.value = panBy(state.value, e.clientX - prev.x, e.clientY - prev.y, base.value, view.value)
  }
}

function onUp(e: PointerEvent) {
  if (!pointers.has(e.pointerId)) return
  pointers.delete(e.pointerId)
  if (pinch) {
    if (pointers.size === 0) pinch = null
    return
  }
  if (pointers.size > 0) return
  const dx = e.clientX - downX
  const dy = e.clientY - downY
  if (!moved && Date.now() - downTime < 400) {
    const now = Date.now()
    if (now - lastTap.t < DOUBLE_TAP_MS && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 30) {
      const c = center(e.clientX, e.clientY)
      state.value = toggleZoom(state.value, c.x, c.y, base.value, view.value)
      lastTap = { t: 0, x: 0, y: 0 }
    } else {
      lastTap = { t: now, x: e.clientX, y: e.clientY }
    }
    return
  }
  // Swipe left/right only when not zoomed.
  if (state.value.scale <= 1.001 && Math.abs(dx) > SWIPE_THRESHOLD && Math.abs(dx) > Math.abs(dy)) go(dx < 0 ? 1 : -1)
}

function onCancel(e: PointerEvent) {
  pointers.delete(e.pointerId)
  if (pointers.size < 2) pinch = null
}

function onWheel(e: WheelEvent) {
  const c = center(e.clientX, e.clientY)
  state.value = zoomAt(state.value, state.value.scale * wheelFactor(e.deltaY), c.x, c.y, base.value, view.value)
}

function onKey(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null
  if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return
  // The viewer never accepts or votes: no key may reach the series view below.
  e.stopImmediatePropagation()
  if (e.key === " " || e.key === "Enter") {
    // Let a focused viewer button do its own click, block everything else.
    if (!(t && t.tagName === "BUTTON" && t.closest(".pz-root"))) e.preventDefault()
    return
  }
  let handled = true
  if (e.key === "Escape") close()
  else if (e.key === "ArrowLeft") go(-1)
  else if (e.key === "ArrowRight") go(1)
  else if (e.key === "+" || e.key === "=") zoomBy(1.5)
  else if (e.key === "-") zoomBy(1 / 1.5)
  else if (e.key === "0") fit()
  else if (e.key === "f" || e.key === "F") handled = true
  else handled = false
  if (handled) e.preventDefault()
}

// Back button on phones closes the viewer: own history entry, router state kept.
let closedByPop = false
let closed = false
function onPop() {
  closedByPop = true
  close()
}

function close() {
  if (closed) return
  closed = true
  if (!closedByPop && history.state && history.state.pcZoom) history.back()
  emit("close")
}

onMounted(() => {
  history.pushState({ ...(history.state || {}), pcZoom: true }, "")
  window.addEventListener("popstate", onPop)
  window.addEventListener("keydown", onKey, true)
  window.addEventListener("resize", measure)
  measure()
  loadPhoto()
})

onBeforeUnmount(() => {
  window.removeEventListener("popstate", onPop)
  window.removeEventListener("keydown", onKey, true)
  window.removeEventListener("resize", measure)
  if (!closed && !closedByPop && history.state && history.state.pcZoom) history.back()
})
</script>

<style scoped>
/* Teleported to body: above the Nextcloud header (#content uses z-index 2001).
   Selectors must not depend on #app. */
.pz-root { position: fixed; inset: 0; z-index: 10050; background: #000; color: #fff; overscroll-behavior: contain; }
.pz-stage { position: absolute; inset: 0; overflow: hidden; touch-action: none; user-select: none; cursor: grab; }
.pz-stage:active { cursor: grabbing; }
.pz-img { position: absolute; max-width: none; max-height: none; transform-origin: center center; will-change: transform; pointer-events: none; display: block; }
.pz-top { position: absolute; top: 0; left: 0; right: 0; display: flex; align-items: center; gap: 8px; padding: 8px; background: linear-gradient(rgba(0, 0, 0, 0.7), rgba(0, 0, 0, 0)); pointer-events: none; }
.pz-top > * { pointer-events: auto; }
.pz-info { flex: 1; min-width: 0; display: flex; gap: 10px; font-weight: 700; font-size: 0.95em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; text-shadow: 0 0 3px #000; }
.pz-count { flex-shrink: 0; opacity: 0.85; }
.pz-btn { min-width: 44px; height: 44px; margin: 0; padding: 0 12px; border: none; border-radius: 22px; background: rgba(0, 0, 0, 0.55); color: #fff; font-size: 22px; font-weight: 700; line-height: 1; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; }
.pz-star { font-size: 28px; padding: 0; width: 48px; height: 48px; border-radius: 50%; }
.pz-star.on { color: #ffd54f; }
.pz-close { font-size: 30px; padding: 0; width: 48px; height: 48px; border-radius: 50%; }
.pz-nav { position: absolute; top: 50%; transform: translateY(-50%); width: 48px; height: 64px; padding: 0; font-size: 40px; border-radius: 10px; }
.pz-prev { left: 8px; }
.pz-next { right: 8px; }
.pz-bottom { position: absolute; left: 50%; bottom: 12px; transform: translateX(-50%); display: flex; gap: 8px; }
.pz-fit { font-size: 15px; }
.pz-btn:disabled { opacity: 0.5; cursor: default; }
/* Nextcloud restyles buttons on :hover/:focus/:active; keep our colors. */
.pz-btn:is(:hover, :focus, :active, :focus-visible) { background: rgba(0, 0, 0, 0.55) !important; border-color: transparent !important; color: #fff !important; }
.pz-star.on:is(:hover, :focus, :active, :focus-visible) { color: #ffd54f !important; }
.pz-btn:focus-visible { outline: 2px solid #4fc3f7 !important; outline-offset: 2px; }
</style>
