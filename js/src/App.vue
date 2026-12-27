<template>
  <div id="app" :class="{ 'pc-cleanup': currentRoute === '/cleanup' }">
    <div class="app-top-bar" :class="{ 'menu-open': menuOpen }">
      <button type="button" class="desk-folder" :title="folderStore.selectedFolder || 'Ordner wählen'" aria-label="Ordner wählen" @click="folderStore.openFolderPicker()">📁 {{ deskFolder }}</button>
      <div class="mobile-bar">
        <button type="button" class="mobile-folder" :title="folderStore.selectedFolder || 'Ordner wählen'" aria-label="Ordner wählen" @click="folderStore.openFolderPicker()">📁 {{ shortFolder }}</button>
        <span class="mobile-page">{{ currentPageName }}</span>
        <div class="mobile-menu-wrap">
          <button type="button" class="mobile-menu-btn" aria-label="Menü" aria-haspopup="true" :aria-expanded="menuOpen ? 'true' : 'false'" @click="menuOpen = !menuOpen">⋮</button>
          <div v-if="menuOpen" class="mobile-menu-backdrop" @click="menuOpen = false"></div>
          <nav v-if="menuOpen" class="mobile-menu">
            <a v-for="p in pages" :key="p.path" :href="'#' + p.path" class="mobile-menu-item" :class="{ active: currentRoute === p.path }" @click.prevent="menuOpen = false; navigate(p.path)">{{ p.name }}</a>
          </nav>
        </div>
      </div>
      <header class="app-header">
        <FolderBar />
      </header>
      <nav class="app-nav">
        <a href="#/" class="nav-link" :class="{ active: currentRoute === '/' }" @click.prevent="navigate('/')">Home</a>
        <a href="#/photos" class="nav-link" :class="{ active: currentRoute === '/photos' }" @click.prevent="navigate('/photos')">Photos</a>
        <a href="#/cleanup" class="nav-link" :class="{ active: currentRoute === '/cleanup' }" @click.prevent="navigate('/cleanup')">Cleanup</a>
        <a href="#/cleanup-execute" class="nav-link" :class="{ active: currentRoute === '/cleanup-execute' }" @click.prevent="navigate('/cleanup-execute')">Execute</a>
        <a href="#/collaboration" class="nav-link" :class="{ active: currentRoute === '/collaboration' }" @click.prevent="navigate('/collaboration')">Team</a>
        <a href="#/settings" class="nav-link" :class="{ active: currentRoute === '/settings' }" @click.prevent="navigate('/settings')">Settings</a>
      </nav>
    </div>
    <main>
      <router-view />
    </main>
    <footer class="app-footer">
      <p>PhotoCleanup v{{ version }} — Collaborative photo cleanup, exclusively vibe coded ✨</p>
    </footer>
  </div>
</template>
<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted, nextTick } from "vue"
import { useRouter, useRoute } from "vue-router"
import FolderBar from "@/components/FolderBar.vue"
import { useFolderStore } from "@/stores/folderStore"

const router = useRouter()
const route = useRoute()
const folderStore = useFolderStore()
const currentRoute = computed(() => route.path)
const version = ref(__APP_VERSION__)

// Pages for the compact mobile header menu (same targets as the desktop nav).
const pages = [
  { path: "/", name: "Home" },
  { path: "/photos", name: "Photos" },
  { path: "/cleanup", name: "Cleanup" },
  { path: "/cleanup-execute", name: "Execute" },
  { path: "/collaboration", name: "Team" },
  { path: "/settings", name: "Settings" },
]
const menuOpen = ref(false)
const currentPageName = computed(() => pages.find((p) => p.path === route.path)?.name ?? "")
// Last folder of the selected path, for the mobile folder button.
const shortFolder = computed(() => {
  const f = folderStore.selectedFolder
  if (!f) return "Ordner wählen"
  const parts = String(f).split("/").filter(Boolean)
  return parts.length ? parts[parts.length - 1] : "/"
})

// Desktop folder button: last two folders of the path (full path in the title).
const deskFolder = computed(() => {
  const f = folderStore.selectedFolder
  if (!f) return "Ordner wählen"
  const parts = String(f).split("/").filter(Boolean)
  if (!parts.length) return "/"
  return parts.length > 2 ? "…/" + parts.slice(-2).join("/") : "/" + parts.join("/")
})

// The outer #app (from templates/main.php) gets the class too, so the cleanup page can be wider.
function markRoute() {
  const outer = document.getElementById("app")
  if (outer) outer.classList.toggle("pc-cleanup", route.path === "/cleanup")
}
watch(() => route.path, () => nextTick(markRoute))

function navigate(path: string) {
  if (route.path === path) {
    window.scrollTo({ top: 0, behavior: "instant" })
    setTimeout(() => window.dispatchEvent(new CustomEvent("cleanup-nav-refresh")), 50)
  } else {
    router.push(path)
  }
}

function enforceScroll() {
  requestAnimationFrame(() => {
    const app = document.getElementById('app')
    const header = document.getElementById('header')
    if (!app) return
    const hh = header ? header.offsetHeight : 50
    app.style.display = 'flex'
    app.style.flexDirection = 'column'
    app.style.overflow = 'hidden'
    // dvh keeps the app above the mobile browser bar; vh is the fallback.
    const unit = typeof CSS !== 'undefined' && CSS.supports && CSS.supports('height', '100dvh') ? '100dvh' : '100vh'
    app.style.height = `calc(${unit} - ${hh}px)`
  })
}

onMounted(() => {
  nextTick(() => { enforceScroll(); markRoute() })
  window.addEventListener('resize', enforceScroll)
})

onUnmounted(() => {
  window.removeEventListener('resize', enforceScroll)
})
</script>
<style>
#app { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Oxygen, Ubuntu, Cantarell, sans-serif; max-width: 1200px; margin: 0 auto; padding: 8px 20px 40px 20px; box-sizing: border-box; width: 100%; display: flex; flex-direction: column; overflow: hidden; height: calc(100vh - 50px); height: calc(100dvh - 50px); }
.app-top-bar { flex-shrink: 0; z-index: 0; background: #fff; padding-bottom: 4px; }
.app-header { text-align: center; margin-bottom: 0; border-bottom: 1px solid #e0e0e0; padding-bottom: 8px; }
.app-header h1 { color: #333; margin: 0; font-size: 1.8em; }
.app-description { color: #666; margin: 8px 0 0; font-size: 0.95em; }
.app-nav { display: flex; justify-content: center; gap: 4px; margin-bottom: 0; padding: 6px; background: #f5f5f5; border-radius: 10px; flex-wrap: wrap; }
.nav-link { padding: 8px 18px; border-radius: 8px; text-decoration: none; color: #555; font-weight: 600; font-size: 0.9em; }
.nav-link:hover { background: #e0e0e0; color: #333; }
.nav-link.active { background: #0082c9; color: #fff !important; }
main { flex: 1; min-height: 0; overflow-y: auto; }
.app-footer { flex-shrink: 0; margin-top: 40px; padding-top: 20px; border-top: 1px solid #e0e0e0; text-align: center; color: #999; font-size: 0.9em; }
.mobile-bar { display: none; }
.desk-folder { display: none; }
/* Desktop: folder button and the six pages in one row (max 52 px); FolderBar row is not shown. */
@media (min-width: 769px) {
  .app-top-bar { display: flex; align-items: center; gap: 8px; height: 52px; max-height: 52px; box-sizing: border-box; padding: 4px 0; border-bottom: 1px solid #e0e0e0; }
  .app-header { display: none; }
  .desk-folder { display: block; flex: 0 1 auto; min-width: 0; max-width: 40%; height: 40px; padding: 0 12px; border: 1px solid #b3d9f2; border-radius: 8px; background: #f0f8ff; color: #0082c9; font-weight: 600; font-size: 0.85em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: pointer; }
  .desk-folder:is(:hover, :focus, :active, :focus-visible) { background: #f0f8ff !important; border-color: #b3d9f2 !important; color: #0082c9 !important; }
  .desk-folder:focus-visible { outline: 2px solid #0082c9 !important; outline-offset: 2px; }
  .app-nav { flex: 1 1 auto; min-width: 0; flex-wrap: nowrap; justify-content: flex-start; overflow-x: auto; padding: 4px; }
  .nav-link { padding: 8px 14px; white-space: nowrap; }
  /* Cleanup page: wider app, no footer, small bottom padding. Other pages keep their width and scroll. */
  #app.pc-cleanup { max-width: 1800px; padding-bottom: 8px; }
  #app.pc-cleanup .app-footer { display: none; }
}
@media (max-width: 768px) {
  #app { padding: 0 8px calc(6px + env(safe-area-inset-bottom)) 8px; max-width: 100vw; }
  .app-footer { display: none; }
  /* Compact header: one row, max 44 px; desktop header and nav are hidden. */
  .app-top-bar { padding-bottom: 0; }
  /* Raise the top bar only while the menu is open, so the menu is above .cleanup-view (z-index 1) but full-screen overlays (z-index 10000) in main still cover the top bar. */
  .app-top-bar.menu-open { position: relative; z-index: 10; }
  .app-header, .app-nav { display: none; }
  .mobile-bar { display: flex; align-items: center; gap: 6px; height: 44px; max-height: 44px; box-sizing: border-box; border-bottom: 1px solid #e0e0e0; background: #fff; }
  .mobile-folder { flex: 0 1 auto; min-width: 0; max-width: 45%; height: 40px; padding: 0 10px; border: 1px solid #b3d9f2; border-radius: 8px; background: #f0f8ff; color: #0082c9; font-weight: 600; font-size: 0.85em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: pointer; }
  .mobile-page { flex: 1; min-width: 0; text-align: center; font-weight: 700; color: #333; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .mobile-menu-wrap { position: relative; flex-shrink: 0; }
  .mobile-menu-btn { width: 44px; height: 44px; border: none; background: transparent; color: #333; font-size: 1.5em; font-weight: 700; cursor: pointer; }
  /* Nextcloud restyles buttons on :hover, :focus and :active; keep our own colors. */
  .mobile-folder:is(:hover, :focus, :active, :focus-visible) { background: #f0f8ff !important; border-color: #b3d9f2 !important; color: #0082c9 !important; }
  .mobile-menu-btn:is(:hover, :focus, :active, :focus-visible) { background: transparent !important; border-color: transparent !important; color: #333 !important; }
  .mobile-folder:focus-visible, .mobile-menu-btn:focus-visible { outline: 2px solid #0082c9 !important; outline-offset: 2px; }
  .mobile-menu-backdrop { position: fixed; inset: 0; z-index: 999; }
  .mobile-menu { position: absolute; right: 0; top: 44px; z-index: 1000; min-width: 170px; display: flex; flex-direction: column; background: #fff; border: 1px solid #ddd; border-radius: 10px; box-shadow: 0 4px 16px rgba(0,0,0,0.18); overflow: hidden; }
  .mobile-menu-item { display: flex; align-items: center; min-height: 44px; padding: 0 16px; color: #333; text-decoration: none; font-weight: 600; }
  .mobile-menu-item.active { background: #0082c9; color: #fff !important; }
}
</style>
