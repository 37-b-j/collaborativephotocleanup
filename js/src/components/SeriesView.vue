<template>
  <div class="series-view" :class="{ 'grid-open': gridOpen }">
    <div v-if="error" class="sv-error" role="alert">{{ error }}</div>

    <template v-if="!gridOpen">
      <div
        ref="photoArea"
        class="sv-photo"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointercancel="onPointerCancel"
      >
        <div ref="photoCard" class="sv-photo-card">
          <img
            v-if="current"
            :key="current.fileId"
            class="sv-photo-img"
            :src="previewUrl(current.fileId, wide ? 2048 : 1024, wide ? 2048 : 1024)"
            :alt="current.name"
            draggable="false"
          />
        </div>
        <span class="sv-title">{{ title }}</span>
        <button
          v-if="!single && current"
          type="button"
          class="sv-star"
          :class="{ on: isStarred(current.fileId) }"
          :aria-pressed="isStarred(current.fileId) ? 'true' : 'false'"
          :aria-label="isStarred(current.fileId) ? 'Stern entfernen' : 'Stern setzen (behalten)'"
          :disabled="blocked"
          @pointerdown.stop
          @click="toggle(current.fileId)"
        >{{ isStarred(current.fileId) ? '★' : '☆' }}</button>
        <div v-if="undoText" class="sv-undo" role="status" @pointerdown.stop>
          <span>{{ undoText }}</span>
          <button type="button" @click="emit('undo')">Rückgängig</button>
        </div>
      </div>

      <div v-if="!single && current" class="sv-reason">{{ reasonLine }}</div>
      <div v-if="warning" class="sv-warning">{{ warning }}</div>

      <div v-if="!single" class="sv-strip" role="list">
        <button type="button" class="sv-grid-btn" aria-label="Raster öffnen" @click="gridOpen = true">Raster</button>
        <!-- Cell with two sibling buttons: show big, and (desktop only) toggle the star. -->
        <div v-for="(p, i) in photos" :key="p.fileId" class="sv-tcell" role="listitem">
          <button
            type="button"
            class="sv-thumb"
            :class="{ on: isStarred(p.fileId), off: !isStarred(p.fileId), current: i === index }"
            :aria-label="'Platz ' + rankOf(p.fileId, i) + (isStarred(p.fileId) ? ', behalten' : ', wird gelöscht')"
            @click="index = i"
          >
            <img :src="previewUrl(p.fileId, wide ? 256 : 128, wide ? 256 : 128)" :alt="p.name" draggable="false" />
            <span class="sv-thumb-rank">{{ rankOf(p.fileId, i) }}</span>
            <span v-if="isStarred(p.fileId)" class="sv-thumb-star">★</span>
          </button>
          <button
            type="button"
            class="sv-tstar"
            :class="{ on: isStarred(p.fileId) }"
            :aria-pressed="isStarred(p.fileId) ? 'true' : 'false'"
            :aria-label="'Platz ' + rankOf(p.fileId, i) + ', Stern umschalten'"
            :disabled="blocked"
            @click="toggle(p.fileId)"
          >{{ isStarred(p.fileId) ? '★' : '☆' }}</button>
        </div>
      </div>
      <p class="sv-keys">Tasten: ← → Foto · Leertaste/S Stern · Enter übernehmen · F Großbild · Esc schließen · Z rückgängig</p>
    </template>

    <div v-else class="sv-grid-wrap">
      <div class="sv-grid-bar">
        <button type="button" :disabled="blocked" @click="setAll(true)">Alle</button>
        <button type="button" :disabled="blocked" @click="setAll(false)">Keine</button>
        <button type="button" :disabled="blocked" @click="setProposal">Vorschlag</button>
        <button type="button" class="sv-done" @click="gridOpen = false">Fertig</button>
      </div>
      <div class="sv-grid">
        <!-- Cell is a div with two sibling buttons (no button inside a button). -->
        <div
          v-for="(p, i) in photos"
          :key="p.fileId"
          class="sv-cell"
          :class="{ on: isStarred(p.fileId), off: !isStarred(p.fileId) }"
        >
          <button
            type="button"
            class="sv-cell-toggle"
            :aria-pressed="isStarred(p.fileId) ? 'true' : 'false'"
            :aria-label="'Platz ' + rankOf(p.fileId, i) + ', Stern umschalten'"
            :disabled="blocked"
            @click="toggle(p.fileId)"
          >
            <img :src="previewUrl(p.fileId, 256, 256)" :alt="p.name" draggable="false" />
            <span class="sv-thumb-rank">{{ rankOf(p.fileId, i) }}</span>
            <span v-if="isStarred(p.fileId)" class="sv-cell-star">★</span>
          </button>
          <button
            type="button"
            class="sv-cell-zoom"
            :aria-label="'Platz ' + rankOf(p.fileId, i) + ' vergrößern'"
            title="Vergrößern"
            @click="openZoom(i)"
          ><svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="#fff" d="M15.5 14h-.79l-.28-.27A6.471 6.471 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z"/></svg></button>
        </div>
      </div>
    </div>

    <div class="sv-actions">
      <template v-if="single">
        <button type="button" class="sv-btn sv-delete" :disabled="blocked" @click="emitVote(0)">Löschen</button>
        <button type="button" class="sv-btn sv-later" :disabled="blocked" @click="emitSkip">Später</button>
        <button type="button" class="sv-btn sv-keep" :disabled="blocked" @click="emitVote(1)">Behalten</button>
      </template>
      <template v-else>
        <button type="button" class="sv-btn sv-later" :disabled="blocked" @click="emitSkip">Später</button>
        <button
          type="button"
          class="sv-btn sv-main"
          :class="{ danger: action.danger, armed: confirmArmed }"
          :disabled="blocked"
          @click="onMain"
        >{{ confirmArmed ? action.confirmLabel : action.label }}</button>
      </template>
    </div>

    <div v-if="undoText && gridOpen" class="sv-undo sv-undo-static" role="status">
      <span>{{ undoText }}</span>
      <button type="button" @click="emit('undo')">Rückgängig</button>
    </div>

    <PhotoZoom
      v-if="zoomOpen && current"
      v-model:index="index"
      :photos="photos"
      :caption="single ? title : reasonLine"
      :starred="isStarred(current.fileId)"
      :star-disabled="blocked"
      :single="single"
      @toggle="toggle"
      @close="zoomOpen = false"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted, onBeforeUnmount } from "vue"
import { previewUrl } from "@/utils/previewUrl"
import PhotoZoom from "@/components/PhotoZoom.vue"
import type { RankedPhoto, Stars } from "@/faceRating/series"
import {
  countStars, mainAction, swipeAllowed, proposedStars, allStars, toggleStar, keyAction, CONFIRM_MS,
} from "@/faceRating/seriesUi"
import type { KeyFocus } from "@/faceRating/seriesUi"

const props = withDefaults(defineProps<{
  photos: Array<{ fileId: number; name: string }>
  ranked: RankedPhoto[]
  stars: Stars
  title: string
  single?: boolean
  busy?: boolean
  error?: string
  undoText?: string
  /** Optional warning of the face detection, shown as one small line. */
  warning?: string
}>(), { single: false, busy: false, error: "", undoText: "", warning: "" })

const emit = defineEmits<{
  (e: "update:stars", stars: Stars): void
  (e: "accept"): void
  (e: "skip"): void
  (e: "vote", vote: 1 | 0): void
  (e: "undo"): void
}>()

// Same swipe rules as the single image swipe in CleanupView (1.0.33):
// horizontal only, threshold 80 px, pointercancel (scroll) aborts.
const SWIPE_THRESHOLD = 80

const index = ref(0)
const gridOpen = ref(false)
const locked = ref(false)
const confirmArmed = ref(false)
let confirmTimer: ReturnType<typeof setTimeout> | null = null

const photoArea = ref<HTMLElement | null>(null)
const photoCard = ref<HTMLElement | null>(null)
const startX = ref(0)
const startY = ref(0)
const swiping = ref(false)

// Full screen viewer (PhotoZoom). It never accepts or votes.
const TAP_MAX_MOVE = 8
const TAP_MAX_MS = 400
const zoomOpen = ref(false)
let startTime = 0

function openZoom(i: number) {
  if (i >= 0 && i < props.photos.length) index.value = i
  disarm()
  zoomOpen.value = true
}

function isTap(e: PointerEvent): boolean {
  return Math.abs(e.clientX - startX.value) < TAP_MAX_MOVE
    && Math.abs(e.clientY - startY.value) < TAP_MAX_MOVE
    && Date.now() - startTime < TAP_MAX_MS
}

function focusKind(t: EventTarget | null): KeyFocus {
  const el = t as HTMLElement | null
  if (!el || !el.tagName) return "none"
  if (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable) return "input"
  if (el.tagName === "BUTTON" || el.tagName === "A" || el.getAttribute("role") === "button") return "button"
  return "none"
}

// Keyboard control; the decision is the pure function keyAction (seriesUi.ts).
function onKey(e: KeyboardEvent) {
  const a = keyAction(e.key, {
    focus: focusKind(e.target),
    mod: e.ctrlKey || e.metaKey || e.altKey,
    zoomOpen: zoomOpen.value,
    gridOpen: gridOpen.value,
    busy: blocked.value,
    single: props.single,
    count: props.photos.length,
    canUndo: !!props.undoText,
  })
  if (!a) return
  e.preventDefault()
  const n = props.photos.length
  switch (a) {
    case "prev": index.value = Math.max(0, index.value - 1); break
    case "next": index.value = Math.min(n - 1, index.value + 1); break
    case "star": if (current.value) toggle(current.value.fileId); break
    case "main": onMain(); break
    case "zoom": openZoom(index.value); break
    case "closeGrid": gridOpen.value = false; break
    case "undo": emit("undo"); break
  }
}

// Desktop layout: bigger previews from 900 px width.
const wideQuery = typeof window !== "undefined" && window.matchMedia ? window.matchMedia("(min-width: 900px)") : null
const wide = ref(!!wideQuery?.matches)
function onWide() { wide.value = !!wideQuery?.matches }

const ids = computed(() => props.photos.map((p) => p.fileId))
const current = computed(() => props.photos[index.value] ?? props.photos[0] ?? null)
const rankMap = computed(() => {
  const m = new Map<number, RankedPhoto>()
  for (const r of props.ranked) m.set(r.fileId, r)
  return m
})
const starred = computed(() => countStars(ids.value, props.stars))
const action = computed(() => mainAction(ids.value.length, starred.value))
const blocked = computed(() => locked.value || props.busy)
const reasonLine = computed(() => {
  if (!current.value) return ""
  const r = rankMap.value.get(current.value.fileId)
  const rank = r ? r.rank : index.value + 1
  return r && r.reason ? `Platz ${rank} · ${r.reason}` : `Platz ${rank}`
})

function rankOf(fileId: number, i: number): number {
  const r = rankMap.value.get(fileId)
  return r ? r.rank : i + 1
}

function isStarred(fileId: number): boolean {
  return !!props.stars[fileId]
}

function disarm() {
  confirmArmed.value = false
  if (confirmTimer) { clearTimeout(confirmTimer); confirmTimer = null }
}

function toggle(fileId: number) {
  if (blocked.value) return
  disarm()
  emit("update:stars", toggleStar(props.stars, fileId))
}

function setAll(value: boolean) {
  if (blocked.value) return
  disarm()
  emit("update:stars", allStars(ids.value, value))
}

function setProposal() {
  if (blocked.value) return
  disarm()
  const proposal = proposedStars(props.ranked)
  const out: Stars = {}
  for (const id of ids.value) out[id] = !!proposal[id]
  emit("update:stars", out)
}

function doAccept() {
  if (blocked.value) return
  disarm()
  locked.value = true
  emit("accept")
}

function onMain() {
  if (blocked.value) return
  if (!action.value.needsConfirm || confirmArmed.value) {
    doAccept()
    return
  }
  confirmArmed.value = true
  confirmTimer = setTimeout(() => { confirmArmed.value = false; confirmTimer = null }, CONFIRM_MS)
}

function emitSkip() {
  if (blocked.value) return
  disarm()
  emit("skip")
}

function emitVote(v: 1 | 0) {
  if (blocked.value) return
  locked.value = true
  emit("vote", v)
}

// A swipe direction is only active if it does something.
function directionAllowed(dx: number): boolean {
  if (props.single) return true
  return dx > 0 && swipeAllowed(ids.value.length, starred.value)
}

function resetCard() {
  if (!photoCard.value) return
  photoCard.value.style.transition = "all 0.3s ease"
  photoCard.value.style.transform = ""
  photoCard.value.style.opacity = "1"
}

function onPointerDown(e: PointerEvent) {
  startX.value = e.clientX
  startY.value = e.clientY
  startTime = Date.now()
  swiping.value = true
  if (photoCard.value) photoCard.value.style.transition = "none"
}

function onPointerMove(e: PointerEvent) {
  if (!swiping.value || blocked.value || !photoCard.value) return
  const dx = e.clientX - startX.value
  const dy = e.clientY - startY.value
  if (Math.abs(dx) < 5 && Math.abs(dy) < 5) return
  if (Math.abs(dx) <= Math.abs(dy) || !directionAllowed(dx)) {
    photoCard.value.style.transform = ""
    photoCard.value.style.opacity = "1"
    return
  }
  photoCard.value.style.transform = "translate(" + dx + "px, 0) rotate(" + dx * 0.05 + "deg)"
  photoCard.value.style.opacity = String(Math.max(0.3, 1 - Math.abs(dx) / 400))
}

function onPointerUp(e: PointerEvent) {
  if (!swiping.value) return
  swiping.value = false
  resetCard()
  // A short tap without movement opens the viewer; a swipe never does.
  if (isTap(e)) { openZoom(index.value); return }
  if (blocked.value) return
  const dx = e.clientX - startX.value
  const dy = e.clientY - startY.value
  if (Math.abs(dx) <= SWIPE_THRESHOLD || Math.abs(dx) <= Math.abs(dy) || !directionAllowed(dx)) return
  if (props.single) emitVote(dx > 0 ? 1 : 0)
  else doAccept()
}

function onPointerCancel() {
  swiping.value = false
  resetCard()
}

// New series: back to rank 1, grid closed, unlocked.
watch(
  () => props.title + "|" + ids.value.join(","),
  () => {
    index.value = 0
    gridOpen.value = false
    zoomOpen.value = false
    locked.value = false
    disarm()
    resetCard()
  },
)

watch(() => props.busy, (b) => { if (!b) locked.value = false })
watch(() => props.error, (msg) => { if (msg) locked.value = false })
watch(() => props.photos.length, (n) => { if (index.value >= n) index.value = 0 })

onMounted(() => {
  window.addEventListener("keydown", onKey)
  wideQuery?.addEventListener?.("change", onWide)
})
onBeforeUnmount(() => {
  disarm()
  window.removeEventListener("keydown", onKey)
  wideQuery?.removeEventListener?.("change", onWide)
})
</script>

<style scoped>
.series-view { height: 100%; display: flex; flex-direction: column; background: #fff; color: #222; box-sizing: border-box; overflow: hidden; }
.sv-error { flex-shrink: 0; margin: 4px 0; padding: 8px 10px; background: #fdecea; color: #b71c1c; border: 1px solid #f5c2c0; border-radius: 8px; font-weight: 600; font-size: 0.9em; }
.sv-photo { position: relative; flex: 1; min-height: 0; display: flex; align-items: center; justify-content: center; background: #fff; touch-action: pan-y pinch-zoom; user-select: none; overflow: hidden; }
.sv-photo-card { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; }
.sv-photo-img { max-width: 100%; max-height: 100%; width: auto; height: auto; object-fit: contain; display: block; border-radius: 8px; pointer-events: none; }
.sv-title { position: absolute; top: 8px; left: 8px; padding: 4px 10px; background: rgba(0, 0, 0, 0.55); color: #fff; border-radius: 8px; font-weight: 700; font-size: 0.9em; pointer-events: none; }
.sv-star { position: absolute; top: 6px; right: 6px; width: 56px; height: 56px; border: none; border-radius: 50%; background: rgba(0, 0, 0, 0.5); color: #fff; font-size: 34px; line-height: 1; cursor: pointer; display: flex; align-items: center; justify-content: center; padding: 0; }
.sv-star.on { color: #ffd54f; }
.sv-reason { flex-shrink: 0; padding: 4px 2px; font-size: 0.9em; font-weight: 600; color: #444; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sv-strip { flex-shrink: 0; display: flex; gap: 6px; overflow-x: auto; overflow-y: hidden; padding: 4px 2px; -webkit-overflow-scrolling: touch; }
.sv-grid-btn { flex-shrink: 0; min-width: 56px; height: 60px; border: 1px solid #ccc; border-radius: 8px; background: #f5f5f5; color: #333; font-weight: 700; font-size: 0.8em; cursor: pointer; }
.sv-thumb { position: relative; flex-shrink: 0; width: 60px; height: 60px; padding: 0; border: 3px solid transparent; border-radius: 8px; overflow: hidden; background: #111; cursor: pointer; }
.sv-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
.sv-thumb.on, .sv-cell.on { border-color: #2e7d32; }
.sv-thumb.off, .sv-cell.off { border-color: #c62828; }
.sv-thumb.off img { filter: brightness(0.45); }
.sv-thumb.current { outline: 2px solid #0082c9; outline-offset: 1px; }
.sv-thumb-rank { position: absolute; left: 2px; bottom: 2px; min-width: 16px; padding: 0 3px; background: rgba(0, 0, 0, 0.65); color: #fff; border-radius: 4px; font-size: 11px; font-weight: 700; line-height: 16px; text-align: center; }
.sv-thumb-star { position: absolute; right: 2px; top: 0; color: #ffd54f; font-size: 14px; text-shadow: 0 0 2px #000; }
.sv-grid-wrap { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.sv-grid-bar { flex-shrink: 0; display: flex; gap: 6px; padding: 4px 0; }
.sv-grid-bar button { flex: 1; min-height: 44px; border: 1px solid #ccc; border-radius: 10px; background: #f5f5f5; color: #333; font-weight: 700; cursor: pointer; }
.sv-grid-bar .sv-done { background: #0082c9; border-color: #0082c9; color: #fff; }
/* Grid rows must never shrink: the grid has a fixed height (flex child), so `auto` rows
   could be squeezed and aspect-ratio on the cell did not apply, cells overlapped.
   Rows are max-content, each cell gets its square area from padding-top: 100%. */
.sv-grid { flex: 1; min-height: 0; overflow-y: auto; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); grid-auto-rows: max-content; gap: 6px; align-content: start; padding: 2px; }
.sv-cell { position: relative; height: 0; padding-top: 100%; border: 3px solid transparent; border-radius: 8px; overflow: hidden; background: #111; box-sizing: border-box; }
.sv-cell-toggle { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; padding: 0; border: none; border-radius: 0; background: #111; cursor: pointer; min-height: 0; }
.sv-cell-toggle img { width: 100%; height: 100%; object-fit: cover; display: block; }
.sv-cell.off .sv-cell-toggle img { filter: brightness(0.45); }
.sv-cell-star { position: absolute; right: 4px; top: 2px; color: #ffd54f; font-size: 20px; text-shadow: 0 0 2px #000; }
.sv-cell-zoom { position: absolute; right: 4px; bottom: 4px; z-index: 1; width: 40px; height: 40px; min-height: 0; margin: 0; padding: 0; border: none; border-radius: 50%; background: rgba(0, 0, 0, 0.6) !important; color: #fff !important; font-size: 18px; line-height: 1; cursor: pointer; display: flex; align-items: center; justify-content: center; }
@media (min-width: 769px) {
  .sv-grid { grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); }
  .sv-cell-zoom { width: 36px; height: 36px; }
}
.sv-actions { flex-shrink: 0; display: flex; gap: 8px; padding: 6px 0 4px; }
.sv-btn { min-height: 48px; border: none; border-radius: 12px; font-weight: 700; font-size: 0.95em; cursor: pointer; padding: 0 12px; }
.sv-btn:disabled, .sv-star:disabled, .sv-cell-toggle:disabled { opacity: 0.5; cursor: default; }
.sv-later { flex: 0 0 auto; min-width: 88px; background: #eee; color: #333; }
.sv-main { flex: 1; background: #2e7d32; color: #fff; }
.sv-main.danger { background: #c62828; }
.sv-main.armed { box-shadow: 0 0 0 3px #ffcdd2; }
.sv-delete { flex: 1; background: #c62828; color: #fff; }
.sv-keep { flex: 1; background: #2e7d32; color: #fff; }
.sv-warning { flex-shrink: 0; padding: 0 2px; font-size: 0.75em; color: #8a6d00; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
/* Undo bar floats over the lower edge of the photo so the photo does not jump. */
.sv-undo { position: absolute; left: 8px; right: 8px; bottom: 8px; z-index: 2; display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 4px 4px 4px 12px; background: rgba(50, 50, 50, 0.92); color: #fff; border-radius: 10px; font-size: 0.9em; }
.sv-undo-static { position: static; flex-shrink: 0; margin-top: 4px; }
.sv-undo button { min-height: 44px; padding: 0 14px; border: none; background: transparent; color: #90caf9; font-weight: 700; cursor: pointer; }
/* Nextcloud restyles buttons on :hover, :focus and :active (light background, black border).
   Keep our own colors in every state; otherwise the white star disappears after a tap
   and grid cells lose their green/red border. */
.sv-star:is(:hover, :focus, :active, :focus-visible) { background: rgba(0, 0, 0, 0.5) !important; border-color: transparent !important; color: #fff !important; }
.sv-star.on:is(:hover, :focus, :active, :focus-visible) { color: #ffd54f !important; }
.sv-grid-btn:is(:hover, :focus, :active, :focus-visible),
.sv-grid-bar button:is(:hover, :focus, :active, :focus-visible) { background: #f5f5f5 !important; border-color: #ccc !important; color: #333 !important; }
.sv-grid-bar .sv-done:is(:hover, :focus, :active, :focus-visible) { background: #0082c9 !important; border-color: #0082c9 !important; color: #fff !important; }
.sv-thumb:is(:hover, :focus, :active, :focus-visible) { background: #111 !important; border-color: transparent !important; }
.sv-thumb.on:is(:hover, :focus, :active, :focus-visible) { border-color: #2e7d32 !important; }
.sv-thumb.off:is(:hover, :focus, :active, :focus-visible) { border-color: #c62828 !important; }
.sv-cell-toggle:is(:hover, :focus, :active, :focus-visible) { background: #111 !important; border-color: transparent !important; }
.sv-cell-zoom:is(:hover, :focus, :active, :focus-visible) { background: rgba(0, 0, 0, 0.6) !important; border-color: transparent !important; color: #fff !important; }
.sv-btn:is(:hover, :focus, :active, :focus-visible) { border-color: transparent !important; }
.sv-later:is(:hover, :focus, :active, :focus-visible) { background: #eee !important; color: #333 !important; }
.sv-main:is(:hover, :focus, :active, :focus-visible),
.sv-keep:is(:hover, :focus, :active, :focus-visible) { background: #2e7d32 !important; color: #fff !important; }
.sv-main.danger:is(:hover, :focus, :active, :focus-visible),
.sv-delete:is(:hover, :focus, :active, :focus-visible) { background: #c62828 !important; color: #fff !important; }
.sv-undo button:is(:hover, :focus, :active, :focus-visible) { background: transparent !important; border-color: transparent !important; color: #90caf9 !important; }
/* Strip cells: on phones the cell is just the 60 px thumb, the separate star button is hidden. */
.sv-tcell { position: relative; flex-shrink: 0; }
.sv-tstar, .sv-keys { display: none; }
/* Desktop from 900 px: big photo left over the full height, 340 px side panel right. */
@media (min-width: 900px) {
  .series-view:not(.grid-open) { display: grid; grid-template-columns: minmax(0, 1fr) 340px; grid-template-rows: auto auto auto minmax(0, 1fr) auto auto; column-gap: 12px; }
  .series-view:not(.grid-open) > * { grid-column: 2; min-width: 0; }
  .series-view:not(.grid-open) > .sv-photo { grid-column: 1; grid-row: 1 / 7; min-height: 0; }
  .series-view:not(.grid-open) > .sv-error { grid-row: 1; }
  .series-view:not(.grid-open) > .sv-reason { grid-row: 2; white-space: normal; padding-top: 6px; }
  .series-view:not(.grid-open) > .sv-warning { grid-row: 3; white-space: normal; }
  .series-view:not(.grid-open) > .sv-strip { grid-row: 4; min-height: 0; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); grid-auto-rows: max-content; align-content: start; gap: 6px; overflow-x: hidden; overflow-y: auto; }
  .series-view:not(.grid-open) > .sv-keys { grid-row: 5; display: block; margin: 4px 0 0; font-size: 0.75em; color: #888; line-height: 1.3; }
  .series-view:not(.grid-open) > .sv-actions { grid-row: 6; }
  .sv-strip .sv-grid-btn { grid-column: 1 / -1; height: 40px; }
  .sv-tcell { height: 0; padding-top: 100%; }
  .sv-tcell .sv-thumb { position: absolute; inset: 0; width: 100%; height: 100%; box-sizing: border-box; }
  .sv-tcell .sv-thumb-star { display: none; }
  .sv-tstar { position: absolute; top: 3px; right: 3px; z-index: 1; display: flex; align-items: center; justify-content: center; width: 30px; height: 30px; min-height: 0; margin: 0; padding: 0; border: none; border-radius: 50%; background: rgba(0, 0, 0, 0.55) !important; color: #fff !important; font-size: 18px; line-height: 1; cursor: pointer; }
  .sv-tstar.on { color: #ffd54f !important; }
  .sv-tstar:disabled { opacity: 0.5; cursor: default; }
  .sv-tstar:is(:hover, :focus, :active, :focus-visible) { background: rgba(0, 0, 0, 0.55) !important; border-color: transparent !important; color: #fff !important; }
  .sv-tstar.on:is(:hover, :focus, :active, :focus-visible) { color: #ffd54f !important; }
  .sv-tstar:focus-visible { outline: 2px solid #fff !important; outline-offset: 1px; }
}
/* Visible keyboard focus. */
.sv-star:focus-visible, .sv-grid-btn:focus-visible, .sv-btn:focus-visible, .sv-grid-bar button:focus-visible, .sv-undo button:focus-visible { outline: 2px solid #0082c9 !important; outline-offset: 2px; }
.sv-thumb:focus-visible, .sv-cell-toggle:focus-visible { outline: 2px solid #0082c9 !important; outline-offset: -2px; }
.sv-cell-zoom:focus-visible { outline: 2px solid #fff !important; outline-offset: 1px; }
</style>
