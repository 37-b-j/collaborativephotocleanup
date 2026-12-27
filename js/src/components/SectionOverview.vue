<template>
  <div class="section-overview">
    <h2 class="so-title">Fotos aufräumen</h2>
    <div class="so-tiles">
      <button v-for="tile in tiles" :key="tile.key" type="button"
        :class="['so-tile', 'so-' + tile.key, { busy: tile.busy, empty: tile.count === 0 }]"
        :disabled="tile.disabled" @click="emit('open', tile.key)">
        <div class="so-head">
          <span class="so-name">{{ tile.title }}</span>
          <span class="so-count">{{ tile.busy ? '' : (tile.count === 0 ? 'Fertig' : (tile.count === 1 ? '1 Foto' : tile.count + ' Fotos')) }}</span>
        </div>
        <p class="so-sentence">{{ tile.sentence }}</p>
        <template v-if="tile.busy && rating">
          <p class="so-progress-text">Bewerte Fotos {{ rating.done }} von {{ rating.total }}</p>
          <div class="so-bar"><div class="so-bar-fill" :style="{ width: ratingPercent + '%' }"></div></div>
        </template>
        <div v-else-if="tile.previews.length > 0" class="so-previews">
          <img v-for="id in tile.previews" :key="id" :src="previewUrl(id, 128, 128)" alt="" loading="lazy" draggable="false" />
        </div>
      </button>
    </div>
    <p v-if="warning" class="so-warning">{{ warning }}</p>
    <button v-if="hasClusters" type="button" class="so-series" @click="emit('series')">Serien einzeln durchgehen</button>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { previewUrl } from '@/utils/previewUrl'
import type { SectionKey } from '@/faceRating/sections'

const props = defineProps<{
  good: number[]
  bad: number[]
  single: number[]
  /** Rating progress while the rating runs, otherwise null. */
  rating: { done: number; total: number } | null
  hasClusters: boolean
  warning?: string
}>()

const emit = defineEmits<{
  (e: 'open', key: SectionKey): void
  (e: 'series'): void
}>()

const ratingPercent = computed(() => {
  if (!props.rating || props.rating.total === 0) return 0
  return Math.round((props.rating.done / props.rating.total) * 100)
})

const tiles = computed(() => {
  const busy = props.rating !== null
  const list: Array<{ key: SectionKey; title: string; sentence: string; ids: number[]; busy: boolean }> = [
    { key: 'good', title: 'Gut', sentence: 'Die besten Fotos jeder Serie', ids: props.good, busy },
    { key: 'bad', title: 'Schlecht', sentence: 'Der Rest der Serien', ids: props.bad, busy },
    { key: 'single', title: 'Einzelfotos', sentence: 'Fotos ohne Serie', ids: props.single, busy: false },
  ]
  return list.map((t) => ({
    key: t.key,
    title: t.title,
    sentence: t.sentence,
    busy: t.busy,
    count: t.ids.length,
    previews: t.ids.slice(0, 4),
    disabled: t.busy || t.ids.length === 0,
  }))
})
</script>

<style scoped>
.section-overview { max-width: 600px; margin: 0 auto; padding: 8px 0 20px; box-sizing: border-box; }
.so-title { font-size: 1.1em; font-weight: 800; color: #333; margin: 0 0 10px; text-align: center; }
.so-tiles { display: flex; flex-direction: column; gap: 10px; }
.so-tile { display: block; width: 100%; min-height: 44px; box-sizing: border-box; text-align: left; padding: 12px 14px; border: none; border-radius: 14px; cursor: pointer; box-shadow: 0 2px 8px rgba(0,0,0,0.08); transition: transform 0.2s; color: #333; font: inherit; }
.so-tile:hover:not(:disabled) { transform: translateY(-1px); }
.so-tile:disabled { cursor: default; opacity: 0.6; }
.so-good { background: #e8f5e9; border-left: 4px solid #4caf50; }
.so-bad { background: #ffebee; border-left: 4px solid #f44336; }
.so-single { background: #e3f2fd; border-left: 4px solid #0082c9; }
.so-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.so-name { font-weight: 800; font-size: 1.05em; }
.so-count { font-weight: 700; font-size: 0.85em; color: #555; white-space: nowrap; }
.so-sentence { margin: 2px 0 6px; font-size: 0.85em; color: #666; }
.so-progress-text { margin: 4px 0; font-size: 0.8em; color: #555; }
.so-bar { height: 6px; background: rgba(0,0,0,0.1); border-radius: 3px; overflow: hidden; }
.so-bar-fill { height: 100%; background: #0082c9; transition: width 0.3s; }
.so-previews { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
.so-previews img { width: 100%; aspect-ratio: 1; object-fit: cover; border-radius: 8px; display: block; min-width: 0; }
.so-warning { margin: 10px 0 0; font-size: 0.8em; color: #e65100; text-align: center; }
.so-series { display: block; margin: 14px auto 0; min-height: 44px; padding: 8px 16px; background: none; border: none; color: #666; text-decoration: underline; cursor: pointer; font-size: 0.85em; }
</style>
