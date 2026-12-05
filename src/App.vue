<script setup lang="ts">
import { onBeforeUnmount, onErrorCaptured, onMounted, ref, useId, watch } from 'vue'
import { RouterLink, RouterView, useRoute } from 'vue-router'
import Dialogs from './components/Dialogs.vue'
import Icon from './components/Icon.vue'
import Search from './components/Search.vue'
import UpdateBar from './components/UpdateBar.vue'
import { useInstall } from './composables/pwa'
import { useApp } from './stores/app'
import { ago } from './utils'

const app = useApp()
const route = useRoute()
const searching = ref(false)
const activityId = useId()
const { canInstall, install } = useInstall()

// A view that throws shows what happened instead of an empty page.
const crash = ref('')
const attemptNo = ref(0)
onErrorCaptured(e => {
  console.error(e)
  crash.value = (e as Error).message || String(e)
  return false
})
watch(() => route.fullPath, () => { crash.value = '' })
function retry() {
  crash.value = ''
  attemptNo.value++
  app.load()
}
const reload = () => location.reload()

const nav = [
  { to: '/', label: 'Dashboard', icon: 'home', match: /^\/$/ },
  { to: '/workspaces', label: 'Workspaces', icon: 'folder', match: /^\/workspaces/ },
  { to: '/workflows', label: 'Workflows', icon: 'flow', match: /^\/workflows/ },
  { to: '/runs', label: 'Runs', icon: 'runs', match: /^\/runs/ },
  { to: '/templates', label: 'Templates', icon: 'templates', match: /^\/templates/ },
  { to: '/settings', label: 'Settings', icon: 'settings', match: /^\/settings/ },
] as const

const initials = () => app.settings.name.trim().split(/\s+/).map(p => p[0]).slice(0, 2).join('').toUpperCase() || 'FP'

function shortcut(e: KeyboardEvent) {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault()
    searching.value = true
  }
}
onMounted(() => { app.load(); addEventListener('keydown', shortcut) })
onBeforeUnmount(() => removeEventListener('keydown', shortcut))
</script>

<template>
  <div class="min-h-dvh md:pl-56">
    <aside class="fixed inset-y-0 left-0 hidden w-56 flex-col border-r border-line bg-surface p-4 md:flex">
      <RouterLink to="/" class="flex items-center gap-2.5 px-2 py-2 text-lg font-bold tracking-tight">
        <svg width="30" height="18" viewBox="0 0 30 18" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" aria-hidden="true"><path d="M3 12c4-9 10-9 13-5M13 11c3 5 10 5 14-5" /></svg>
        Flowpatch
      </RouterLink>
      <nav class="mt-6 space-y-1" aria-label="Main">
        <RouterLink v-for="n in nav" :key="n.to" :to="n.to" class="flex items-center gap-3 rounded-lg px-3 py-2.5 font-medium" :class="n.match.test(route.path) ? 'bg-ink text-on-ink' : 'hover:bg-subtle'">
          <Icon :name="n.icon" />{{ n.label }}
        </RouterLink>
      </nav>
      <div class="mt-auto inline-flex gap-1 self-start rounded-lg bg-subtle p-1" role="group" aria-label="Theme">
        <button v-for="t in (['light', 'dark'] as const)" :key="t" type="button" class="rounded-md p-1.5" :class="app.settings.theme === t && 'bg-surface'" :aria-pressed="app.settings.theme === t" :aria-label="`${t} theme`" @click="app.settings.themeMode = t">
          <Icon :name="t === 'light' ? 'sun' : 'moon'" :size="18" />
        </button>
      </div>
    </aside>

    <header class="flex items-center gap-2 px-4 pt-3 sm:px-6 lg:px-8">
      <button type="button" class="flex min-h-10 max-w-lg grow items-center gap-3 rounded-lg border border-line bg-surface px-3 text-muted" @click="searching = true">
        <Icon name="search" /><span class="grow text-left">Search anything…</span><kbd class="hidden font-sans text-xs sm:inline">Ctrl / ⌘ K</kbd>
      </button>
      <span class="grow" />
      <button v-if="canInstall" type="button" class="btn" aria-label="Install app" @click="install"><Icon name="download" :size="18" /><span class="hidden sm:inline">Install</span></button>
      <button type="button" class="btn btn-ghost btn-icon" :popovertarget="activityId" aria-label="Recent activity"><Icon name="bell" /></button>
      <div :id="activityId" popover class="fixed inset-auto right-4 top-16 m-0 max-h-[70dvh] w-80 overflow-auto rounded-lg border border-line bg-surface text-ink">
        <h2 class="border-b border-line px-4 py-3">Recent activity</h2>
        <div v-for="a in app.recentActivity.slice(0, 8)" :key="a.id" class="list-row justify-between"><span class="min-w-0 break-words">{{ a.text }}</span><span class="shrink-0 text-xs text-muted">{{ ago(a.at) }}</span></div>
        <p v-if="!app.activity.length" class="p-4 text-muted">Nothing yet.</p>
      </div>
      <button type="button" class="btn btn-ghost btn-icon md:hidden" aria-label="Toggle theme" @click="app.settings.themeMode = app.settings.theme === 'dark' ? 'light' : 'dark'">
        <Icon :name="app.settings.theme === 'dark' ? 'sun' : 'moon'" />
      </button>
      <RouterLink to="/settings" class="grid size-9 shrink-0 place-items-center rounded-full bg-ink text-xs font-semibold text-on-ink" aria-label="Profile and settings">{{ initials() }}</RouterLink>
    </header>

    <main class="mx-auto max-w-7xl px-4 pb-28 pt-6 sm:px-6 md:pb-10 lg:px-8">
      <p v-if="app.loadError" class="card p-4 text-bad">{{ app.loadError }}</p>
      <p v-else-if="!app.ready" class="text-muted">Loading…</p>
      <div v-else-if="crash" class="card space-y-3 p-4" role="alert">
        <h2>This screen could not be shown</h2>
        <p class="break-words text-bad">{{ crash }}</p>
        <div class="flex gap-2"><button type="button" class="btn btn-primary" @click="retry">Try again</button><button type="button" class="btn" @click="reload">Reload app</button></div>
      </div>
      <RouterView v-else v-slot="{ Component }">
        <component :is="Component" :key="`${route.params.fid ?? route.params.rid ?? route.params.newer ?? route.params.sid ?? route.params.wid ?? route.path}:${attemptNo}`" />
      </RouterView>
    </main>

    <nav class="fixed inset-x-0 bottom-0 z-20 grid grid-cols-6 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden" aria-label="Main">
      <RouterLink v-for="n in nav" :key="n.to" :to="n.to" class="flex min-w-0 flex-col items-center gap-1 py-2 text-[10px] font-medium" :class="n.match.test(route.path) ? 'text-ink' : 'text-muted'">
        <Icon :name="n.icon" :size="22" /><span class="max-w-full truncate">{{ n.label }}</span>
      </RouterLink>
    </nav>
  </div>
  <Search v-if="searching" @close="searching = false" />
  <Dialogs />
  <UpdateBar />
</template>
