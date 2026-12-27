<template>
  <div class="cleanup-view" :class="{ 'cleanup-series': showSeries }">
    <div v-if="!folderStore.selectedFolder" class="empty-state">
      <div class="empty-icon">👁</div>
      <h2>Kein Ordner ausgewählt</h2>
      <p>Wähle oben einen Ordner mit Fotos aus, den du aufräumen möchtest.</p>
    </div>

    <div v-else-if="loading" class="loading-screen"><div class="spinner"></div><p>Lade Bilder und Serien …</p></div>

    <div v-else-if="error" class="error-screen"><p>{{ error }}</p><button @click="loadAll">Neu laden</button></div>

    <div v-else-if="photos.length === 0 && clusters.length === 0 && !scanBanner" class="empty-state">
      <div class="empty-icon">👭</div>
      <h2>Keine Bilder</h2>
      <p>Im Ordner wurden keine Bilder gefunden.</p>
    </div>

    <div v-else-if="scanBanner" class="scan-banner">
      <div class="scan-banner-icon">🔍</div>
      <div class="scan-banner-text">
        <strong>{{ scanBanner.hashedImages }} / {{ scanBanner.totalImages }}</strong> Bilder analysiert
        <span v-if="scanBanner.pendingImages > 0"> — noch <strong>{{ scanBanner.pendingImages }}</strong> ausstehend</span>
      </div>
      <div class="scan-banner-bar"><div class="scan-banner-fill" :style="{ width: scanPercent + '%' }"></div></div>
      <p class="scan-banner-hint">Serien werden geladen, sobald die Analyse abgeschlossen ist. Einzelfotos kannst du schon jetzt durchsehen.</p>
      <button class="scan-banner-skip" @click="skipScan">Zu den Einzelfotos</button>
    </div>

    <div v-else-if="done" class="empty-state">
      <div class="empty-icon">🚉</div>
      <h2>Fertig!</h2>
      <p>{{ clusters.length > 0 ? 'Alle Serien und Fotos bewertet.' : 'Alle Bilder bewertet.' }}</p>
      <div class="final-stats">
        <div class="stat-card keep">Behalten: {{ stats.keep }}</div>
        <div class="stat-card delete">Löschen: {{ stats.delete }}</div>
        <div class="stat-card skip">Übersprungen: {{ stats.skip }}</div>
      </div>
      <div v-if="undo" class="undo-inline">
        <span>{{ undo.text }}</span>
        <button type="button" @click="doUndo">Rückgängig</button>
      </div>
      <p v-if="resetError" class="rating-warning">{{ resetError }}</p>
      <button class="reset-btn" style="margin-top:12px" :disabled="resetBusy" @click="resetAll">
        {{ resetConfirm ? "Wirklich " + resetCount + " Stimmen zurücksetzen?" : "Neustart (gleicher Ordner)" }}
      </button>
    </div>

    <SeriesView
      v-else-if="showSeries && view"
      :photos="view.photos"
      :ranked="view.ranked"
      :stars="view.stars"
      :title="title"
      :single="view.single"
      :busy="busy"
      :error="actionError"
      :undo-text="undo ? undo.text : ''"
      :warning="ratingWarning"
      @update:stars="onStars"
      @accept="acceptSeries"
      @skip="skipCurrent"
      @vote="voteSingle"
      @undo="doUndo"
    />

    <div v-else-if="currentItem" class="loading-screen">
      <div class="spinner"></div>
      <p>Bewerte Serie {{ title }} … Foto {{ waiting.done }} von {{ waiting.total }}</p>
      <p v-if="ratingWarning" class="rating-warning">{{ ratingWarning }}</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch } from "vue"
import { generateUrl, getCSRFToken } from "@/utils/helpers"
import { useFolderStore } from "@/stores/folderStore"
import SeriesView from "@/components/SeriesView.vue"
import { rateClusters } from "@/faceRating/useFaceRating"
import { getSharpTolerance } from "@/faceRating/settings"
import { rankSeries, initialStars, type RankedPhoto, type Stars, type Votes } from "@/faceRating/series"
import {
  buildQueue, counterText, mergeVotes, chunks, splitStars, snapshotVotes, undoPlan, applySnapshot, ratedCount,
  folderPhotoIds, resetIds, folderStats, runLimited,
  type QueueItem,
} from "@/faceRating/flow"
import type { PhotoScore } from "@/faceRating/score"
import type { FaceBox } from "@/faceRating/cache"

const folderStore = useFolderStore()

interface Photo { fileId: number; name: string; size: number; path: string }
interface ClusterImage { fileId: number; name: string; size: number; faceBoxes?: FaceBox[]; phash?: string | null }
interface Cluster { id: number; images: ClusterImage[] }
interface Prepared { photos: Array<{ fileId: number; name: string }>; ranked: RankedPhoto[]; stars: Stars }
interface Undo { text: string; round: 1 | 2; queue: QueueItem[]; index: number; prev: Votes; stars: Stars | null; item: QueueItem }

const SK = "swipe_votes_cleanup"
const UNDO_MS = 6000

const loading = ref(false)
const error = ref<string | null>(null)
const photos = ref<Photo[]>([])
const clusters = ref<Cluster[]>([])
const votes = ref<Votes>({})
const scanBanner = ref<{ totalImages: number; hashedImages: number; pendingImages: number } | null>(null)
const round = ref<1 | 2>(1)
const queue = ref<QueueItem[]>([])
const index = ref(0)
const done = ref(false)
const prepared = ref(new Map<number, Prepared>())
const busy = ref(false)
const actionError = ref("")
const undo = ref<Undo | null>(null)
const ratingWarning = ref("")
const ratingTick = ref(0)
let scores = new Map<number, PhotoScore | null>()
let ratingAbort: AbortController | null = null
let undoTimer: ReturnType<typeof setTimeout> | null = null
let scanPollInterval: ReturnType<typeof setInterval> | null = null

const clusterById = computed(() => new Map(clusters.value.map((c) => [c.id, c])))
const photoById = computed(() => new Map(photos.value.map((p) => [p.fileId, p])))
const singles = computed(() => {
  const inSeries = new Set<number>()
  for (const c of clusters.value) for (const img of c.images) inSeries.add(img.fileId)
  return photos.value.filter((p) => !inSeries.has(p.fileId)).map((p) => p.fileId)
})
const currentItem = computed<QueueItem | null>(() => (done.value ? null : queue.value[index.value] ?? null))
const title = computed(() => counterText(queue.value, index.value))

const view = computed<(Prepared & { single: boolean }) | null>(() => {
  const item = currentItem.value
  if (!item) return null
  if (item.kind === "single") {
    const p = photoById.value.get(item.fileId)
    return { photos: [{ fileId: item.fileId, name: p ? p.name : "Bild" }], ranked: [], stars: {}, single: true }
  }
  const prep = prepared.value.get(item.id)
  return prep ? { ...prep, single: false } : null
})
const showSeries = computed(() => !!view.value)

const waiting = computed(() => {
  void ratingTick.value
  const item = currentItem.value
  const c = item && item.kind === "series" ? clusterById.value.get(item.id) : null
  return c ? { done: ratedCount(c.images, scores), total: c.images.length } : { done: 0, total: 0 }
})

// Photos of the selected folder; votes holds the votes of all folders.
const folderIds = computed(() => folderPhotoIds(photos.value, clusters.value))
const stats = computed(() => folderStats(folderIds.value, votes.value))
const resetCount = computed(() => resetIds(folderIds.value, votes.value).length)
const resetConfirm = ref(false)
const resetBusy = ref(false)
const resetError = ref("")
let resetTimer: ReturnType<typeof setTimeout> | null = null
let loadSeq = 0

const scanPercent = computed(() => {
  if (!scanBanner.value || scanBanner.value.totalImages === 0) return 0
  return Math.round((scanBanner.value.hashedImages / scanBanner.value.totalImages) * 100)
})

function saveToStorage() { try { localStorage.setItem(SK, JSON.stringify(votes.value)) } catch (e) { /* ignore */ } }
function loadFromStorage(): Votes { try { const d = localStorage.getItem(SK); return d ? JSON.parse(d) : {} } catch (e) { return {} } }

function headers(json = false): Record<string, string> {
  const h: Record<string, string> = { "X-Requested-With": "XMLHttpRequest" }
  if (json) { h["Content-Type"] = "application/json"; h["requesttoken"] = getCSRFToken() }
  return h
}

// ---- Loading ----

async function loadVotes(seq: number) {
  let server: Array<{ fileId: number; vote: number }> | null = null
  try {
    const resp = await fetch(generateUrl("api/v1/my-votes"), { headers: headers() })
    if (resp.ok) {
      const data = await resp.json()
      if (Array.isArray(data.votes)) server = data.votes
    }
  } catch (e) { console.warn("[CleanupView] my-votes failed, using local votes", e) }
  if (seq !== loadSeq) return
  votes.value = mergeVotes(loadFromStorage(), server)
  saveToStorage()
}

async function loadPhotos(seq: number) {
  const params = new URLSearchParams({ folder: folderStore.selectedFolder!, subfolders: String(folderStore.includeSubfolders) })
  const resp = await fetch(generateUrl("api/v1/photos") + "?" + params.toString(), { headers: headers() })
  if (seq !== loadSeq) return
  if (!resp.ok) throw new Error("HTTP " + resp.status)
  const data = await resp.json()
  if (seq !== loadSeq) return
  if (data.error) throw new Error(data.error)
  photos.value = (data.photos || []).map((img: any) => ({
    fileId: Number(img.fileId || img.id), name: img.name || "Bild", size: img.size || 0, path: img.path || "",
  }))
}

async function loadClusters(seq: number = loadSeq) {
  try {
    const threshold = localStorage.getItem("photocleanup_cluster_threshold")
    const params: Record<string, string> = { folder: folderStore.selectedFolder! }
    if (threshold) params.threshold = threshold
    const resp = await fetch(generateUrl("api/v1/similar-clusters") + "?" + new URLSearchParams(params).toString(), { headers: headers() })
    if (!resp.ok || seq !== loadSeq) return
    const data = await resp.json()
    if (seq !== loadSeq) return
    clusters.value = Array.isArray(data.clusters) ? data.clusters : []
    if (data.needsScan) {
      if (!scanDismissed) scanBanner.value = {
        totalImages: data.totalImages ?? 0,
        hashedImages: data.hashedImages ?? 0,
        pendingImages: (data.totalImages ?? 0) - (data.hashedImages ?? 0),
      }
      startScanPolling()
    } else {
      scanBanner.value = null
    }
  } catch (e) { console.error("[CleanupView] cluster load error", e) }
}

let scanDismissed = false
function skipScan() { scanDismissed = true; scanBanner.value = null }

async function checkScanProgress() {
  if (!folderStore.selectedFolder) return
  try {
    const params = new URLSearchParams({ folder: folderStore.selectedFolder })
    const resp = await fetch(generateUrl("api/v1/scan-status") + "?" + params.toString(), { headers: headers() })
    if (!resp.ok) return
    const data = await resp.json()
    if (data.ready) {
      const seq = loadSeq
      stopScanPolling()
      scanBanner.value = null
      await loadClusters(seq)
      if (seq !== loadSeq) return
      startFlow()
      return
    }
    if (!scanDismissed) scanBanner.value = {
      totalImages: data.totalImages ?? 0, hashedImages: data.hashedImages ?? 0, pendingImages: data.pendingImages ?? 0,
    }
  } catch (e) { console.warn("[CleanupView] scan status check failed", e) }
}

function startScanPolling() { if (!scanPollInterval) scanPollInterval = setInterval(checkScanProgress, 5000) }
function stopScanPolling() { if (scanPollInterval) { clearInterval(scanPollInterval); scanPollInterval = null } }

async function loadAll() {
  if (!folderStore.selectedFolder) return
  const seq = ++loadSeq
  abortRating()
  clearUndo()
  clearResetConfirm()
  resetError.value = ""
  stopScanPolling()
  scanDismissed = false
  loading.value = true
  error.value = null
  photos.value = []
  clusters.value = []
  try {
    await loadVotes(seq)
    if (seq !== loadSeq) return
    await loadPhotos(seq)
    if (seq !== loadSeq) return
    await loadClusters(seq)
    if (seq !== loadSeq) return
  } catch (e: any) {
    if (seq !== loadSeq) return
    error.value = e?.message || "Fehler"
  } finally {
    if (seq === loadSeq) loading.value = false
  }
  if (!error.value) startFlow()
}

// ---- Queue and rating ----

function startFlow() {
  abortRating()
  clearUndo()
  prepared.value = new Map()
  scores = new Map()
  ratingWarning.value = ""
  actionError.value = ""
  round.value = 1
  index.value = 0
  done.value = false
  queue.value = buildQueue(clusters.value, singles.value, votes.value, 1)
  if (queue.value.length === 0) nextRound()
  void startRating()
}

function nextRound() {
  if (round.value === 1) {
    round.value = 2
    index.value = 0
    queue.value = buildQueue(clusters.value, singles.value, votes.value, 2)
    if (queue.value.length > 0) return
  }
  done.value = true
}

function advance() {
  actionError.value = ""
  if (index.value + 1 < queue.value.length) index.value++
  else nextRound()
  prepareReady()
}

// Rank and star a series once, as soon as all its photos are rated; never recomputed.
function prepare(c: Cluster) {
  const ranked = rankSeries(c.images, scores, getSharpTolerance())
  const byId = new Map(c.images.map((img) => [img.fileId, img]))
  const list = ranked.map((r) => ({ fileId: r.fileId, name: byId.get(r.fileId)?.name || "Bild" }))
  const map = new Map(prepared.value)
  map.set(c.id, { photos: list, ranked, stars: initialStars(ranked, votes.value) })
  prepared.value = map
}

function prepareReady(force = false) {
  const item = currentItem.value
  if (!item || item.kind !== "series" || prepared.value.has(item.id)) return
  const c = clusterById.value.get(item.id)
  if (c && (force || ratedCount(c.images, scores) === c.images.length)) prepare(c)
}

function abortRating() {
  if (ratingAbort) { ratingAbort.abort(); ratingAbort = null }
}

let ratingFailed = false
async function startRating() {
  ratingFailed = false
  const open = new Set<number>()
  for (const r of [1, 2] as const) {
    for (const q of buildQueue(clusters.value, [], votes.value, r)) if (q.kind === "series") open.add(q.id)
  }
  const list = [...open].map((id) => clusterById.value.get(id)).filter((c): c is Cluster => !!c)
  if (list.length === 0) return
  const ctrl = new AbortController()
  ratingAbort = ctrl
  const local = scores
  try {
    await rateClusters(list, () => {
      if (local !== scores) return
      ratingTick.value++
      prepareReady()
    }, ctrl.signal, { scores: local, onWarning: (m) => { ratingWarning.value = m } })
  } catch (e: any) {
    if (e?.name === "AbortError") return
    console.warn("[CleanupView] rating failed", e)
    ratingFailed = true
  }
  if (local === scores) prepareReady(ratingFailed)
}
watch(currentItem, () => prepareReady(ratingFailed))

// ---- Server calls ----

async function bulk(kind: "bulk-keep" | "bulk-delete", ids: number[]) {
  for (const chunk of chunks(ids)) {
    const resp = await fetch(generateUrl("api/v1/vote/" + kind), {
      method: "POST", headers: headers(true), body: JSON.stringify({ fileIds: chunk }),
    })
    if (!resp.ok) throw new Error("HTTP " + resp.status)
    const data = await resp.json().catch(() => null)
    if (data && (data.success === false || (Array.isArray(data.errorDetails) && data.errorDetails.length > 0))) {
      throw new Error("Teilweise fehlgeschlagen")
    }
  }
}

async function removeVote(fileId: number) {
  const resp = await fetch(generateUrl("api/v1/vote/delete"), {
    method: "DELETE", headers: headers(true), body: JSON.stringify({ fileId }),
  })
  if (!resp.ok && resp.status !== 404) throw new Error("HTTP " + resp.status)
}

// ---- Actions ----

function onStars(s: Stars) {
  const item = currentItem.value
  if (!item || item.kind !== "series") return
  const prep = prepared.value.get(item.id)
  if (!prep) return
  const map = new Map(prepared.value)
  map.set(item.id, { ...prep, stars: { ...s } })
  prepared.value = map
}

function clearUndo() {
  if (undoTimer) { clearTimeout(undoTimer); undoTimer = null }
  undo.value = null
}

function offerUndo(u: Undo) {
  clearUndo()
  undo.value = u
  undoTimer = setTimeout(() => { undo.value = null; undoTimer = null }, UNDO_MS)
}

function setLocal(ids: number[], v: number) {
  const next = { ...votes.value }
  for (const id of ids) next[id] = v
  votes.value = next
  saveToStorage()
}

async function acceptSeries() {
  const item = currentItem.value
  const prep = view.value
  if (!item || item.kind !== "series" || !prep || busy.value) return
  const ids = prep.photos.map((p) => p.fileId)
  const { keep, del } = splitStars(ids, prep.stars)
  const prev = snapshotVotes(ids, votes.value)
  const state = { round: round.value, queue: queue.value, index: index.value }
  busy.value = true
  actionError.value = ""
  try {
    if (keep.length) await bulk("bulk-keep", keep)
    if (keep.length) setLocal(keep, 1)
    if (del.length) await bulk("bulk-delete", del)
    if (del.length) setLocal(del, 0)
  } catch (e) {
    console.warn("[CleanupView] accept failed", e)
    actionError.value = "Speichern hat nicht geklappt. Die Serie bleibt stehen, bitte noch einmal versuchen."
    busy.value = false
    return
  }
  busy.value = false
  offerUndo({ text: "Vorgemerkt", ...state, prev, stars: { ...prep.stars }, item })
  advance()
}

async function voteSingle(v: 1 | 0) {
  const item = currentItem.value
  if (!item || item.kind !== "single" || busy.value) return
  const prev = snapshotVotes([item.fileId], votes.value)
  const state = { round: round.value, queue: queue.value, index: index.value }
  busy.value = true
  actionError.value = ""
  try {
    await bulk(v === 1 ? "bulk-keep" : "bulk-delete", [item.fileId])
    setLocal([item.fileId], v)
  } catch (e) {
    console.warn("[CleanupView] vote failed", e)
    actionError.value = "Speichern hat nicht geklappt. Das Foto bleibt stehen, bitte noch einmal versuchen."
    busy.value = false
    return
  }
  busy.value = false
  offerUndo({ text: v === 1 ? "Behalten" : "Vorgemerkt", ...state, prev, stars: null, item })
  advance()
}

// Skip: vote -1 only locally, like before.
function skipCurrent() {
  const item = currentItem.value
  if (!item || busy.value) return
  const ids = item.kind === "single" ? [item.fileId] : (view.value?.photos.map((p) => p.fileId) ?? [])
  const open = ids.filter((id) => votes.value[id] === undefined || votes.value[id] === -1)
  setLocal(open, -1)
  clearUndo()
  advance()
}

async function doUndo() {
  const u = undo.value
  if (!u || busy.value) return
  clearUndo()
  busy.value = true
  const plan = undoPlan(u.prev)
  try {
    if (plan.keep.length) await bulk("bulk-keep", plan.keep)
    if (plan.del.length) await bulk("bulk-delete", plan.del)
    for (const id of plan.remove) await removeVote(id)
  } catch (e) {
    console.warn("[CleanupView] undo failed", e)
    actionError.value = "Rückgängig hat nicht geklappt."
    busy.value = false
    return
  }
  votes.value = applySnapshot(votes.value, u.prev)
  saveToStorage()
  round.value = u.round
  queue.value = u.queue
  index.value = u.index
  done.value = false
  actionError.value = ""
  if (u.item.kind === "series" && u.stars) {
    const prep = prepared.value.get(u.item.id)
    if (prep) {
      const map = new Map(prepared.value)
      map.set(u.item.id, { ...prep, stars: u.stars })
      prepared.value = map
    }
  }
  busy.value = false
}

const RESET_CONFIRM_MS = 4000
const RESET_PARALLEL = 5

function clearResetConfirm() {
  if (resetTimer) { clearTimeout(resetTimer); resetTimer = null }
  resetConfirm.value = false
}

// Restart of the selected folder: first tap asks, second tap removes only the votes of this folder's photos.
async function resetAll() {
  if (resetBusy.value) return
  if (!resetConfirm.value) {
    resetConfirm.value = true
    resetTimer = setTimeout(() => { resetConfirm.value = false; resetTimer = null }, RESET_CONFIRM_MS)
    return
  }
  clearResetConfirm()
  resetBusy.value = true
  resetError.value = ""
  const ids = folderIds.value
  const serverIds = resetIds(ids, votes.value)
  const ok = new Set(await runLimited(serverIds, RESET_PARALLEL, removeVote))
  const failed = serverIds.length - ok.size
  const serverSet = new Set(serverIds)
  const next = { ...votes.value }
  for (const id of ids) {
    // Server votes only when the call succeeded; local-only votes (-1) always.
    if (!serverSet.has(id) || ok.has(id)) delete next[id]
  }
  votes.value = next
  saveToStorage()
  resetBusy.value = false
  if (failed > 0) {
    resetError.value = "Zurücksetzen hat nicht ganz geklappt, bitte noch einmal versuchen."
    return
  }
  folderStore.triggerRefresh()
}

// ---- Lifecycle ----

watch(() => [folderStore.selectedFolder, folderStore.refreshCounter], () => {
  if (folderStore.selectedFolder) loadAll()
})

const navHandler = () => { window.scrollTo({ top: 0 }) }

onMounted(() => {
  votes.value = loadFromStorage()
  window.addEventListener("cleanup-nav-refresh", navHandler)
  if (folderStore.selectedFolder) loadAll()
})

onUnmounted(() => {
  window.removeEventListener("cleanup-nav-refresh", navHandler)
  stopScanPolling()
  abortRating()
  clearUndo()
  clearResetConfirm()
  loadSeq++
})
</script>

<style scoped>
.cleanup-view { position: relative; z-index: 1; max-width: 600px; margin: 0 auto; background: #fff; border-radius: 14px; padding: 8px 10px 12px; box-sizing: border-box; }
.cleanup-view.cleanup-series { height: 100%; display: flex; flex-direction: column; padding: 4px 6px; }
/* Desktop: use the full width of #app (no 600 px limit). */
@media (min-width: 769px) { .cleanup-view { max-width: none; } }
.loading-screen, .error-screen, .empty-state { display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 40px; color: #666; gap: 12px; text-align: center; }
.empty-icon { font-size: 48px; }
.spinner { width: 32px; height: 32px; border: 3px solid #e0e0e0; border-top-color: #0082c9; border-radius: 50%; animation: spin 0.8s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
.error-screen { color: #c62828; }
.error-screen button, .reset-btn { min-height: 44px; padding: 8px 20px; background: #0082c9; color: #fff; border: none; border-radius: 8px; cursor: pointer; font-size: 0.9em; }
.final-stats { display: flex; gap: 12px; flex-wrap: wrap; justify-content: center; }
.stat-card { padding: 8px 16px; border-radius: 8px; font-weight: 700; font-size: 0.9em; }
.stat-card.keep { background: #e8f5e9; color: #2e7d32; }
.stat-card.delete { background: #ffebee; color: #c62828; }
.stat-card.skip { background: #fff3e0; color: #e65100; }
.rating-warning { font-size: 0.8em; color: #8a6d00; }
.undo-inline { display: flex; align-items: center; gap: 8px; padding: 4px 4px 4px 12px; background: #323232; color: #fff; border-radius: 10px; }
.undo-inline button { min-height: 44px; padding: 0 14px; border: none; background: transparent; color: #90caf9; font-weight: 700; cursor: pointer; }
.scan-banner { display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 24px 16px; text-align: center; color: #333; }
.scan-banner-icon { font-size: 40px; }
.scan-banner-bar { width: 100%; max-width: 360px; height: 8px; background: #e0e0e0; border-radius: 4px; overflow: hidden; }
.scan-banner-fill { height: 100%; background: #0082c9; transition: width 0.3s; }
.scan-banner-hint { font-size: 0.85em; color: #666; }
.scan-banner-skip { min-height: 44px; padding: 8px 20px; background: #0082c9; color: #fff; border: none; border-radius: 8px; cursor: pointer; }
</style>
