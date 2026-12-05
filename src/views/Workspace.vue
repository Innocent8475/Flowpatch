<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import Empty from '../components/Empty.vue'
import Icon from '../components/Icon.vue'
import ImportDialog from '../components/ImportDialog.vue'
import Menu from '../components/Menu.vue'
import RunList from '../components/RunList.vue'
import Status from '../components/Status.vue'
import { useActions } from '../composables/actions'
import { attempt, confirmAction } from '../composables/ui'
import { useApp } from '../stores/app'
import type { ExportRecord } from '../types'
import { ago, bytes, count, download, plural } from '../utils'

const props = defineProps<{ wid: string; tab?: string }>()
const app = useApp()
const router = useRouter()
const actions = useActions()

const tabs = ['overview', 'sources', 'workflows', 'runs', 'exports', 'settings'] as const
const current = computed(() => props.tab || 'overview')
const workspace = computed(() => app.workspaces.find(w => w.id === props.wid))
const query = ref('')
watch(current, () => { query.value = '' })
const match = (s: string) => s.toLowerCase().includes(query.value.trim().toLowerCase())

const sources = computed(() => app.sources.filter(s => s.workspaceId === props.wid && match(s.name)))
const workflows = computed(() => app.workflows.filter(f => f.workspaceId === props.wid && match(f.name)))
const runs = computed(() => app.recentRuns.filter(r => r.workspaceId === props.wid && match(r.workflowName)))
const exportsList = computed(() => app.exports.filter(e => e.workspaceId === props.wid && match(e.name)).sort((a, b) => b.createdAt.localeCompare(a.createdAt)))
const activity = computed(() => app.recentActivity.filter(a => a.workspaceId === props.wid).slice(0, 10))
const lastRun = (id: string) => app.recentRuns.find(r => r.workflowId === id)?.status

const importing = ref<{ replaceId?: string } | null>(null)

const redownload = (e: ExportRecord) => attempt(async () => {
  const blob = await app.getExportBlob(e.id)
  if (!blob) throw new Error('This export is no longer stored.')
  download(blob, e.name)
})
async function removeExport(e: ExportRecord) {
  if (await confirmAction('Delete export?', e.name)) await attempt(() => app.dropExport(e.id))
}
async function remove() {
  await actions.deleteWorkspace(workspace.value!)
  if (!workspace.value) router.push('/workspaces')
}
</script>

<template>
  <Empty v-if="!workspace" icon="folder" title="Workspace not found"><RouterLink to="/workspaces" class="btn">Back to workspaces</RouterLink></Empty>
  <div v-else class="space-y-4">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div class="min-w-0">
        <RouterLink to="/workspaces" class="text-xs text-muted">Workspaces</RouterLink>
        <h1 class="break-words">{{ workspace.name }}</h1>
        <p class="text-muted">{{ workspace.description }}</p>
      </div>
      <div class="flex gap-2">
        <button type="button" class="btn" @click="importing = {}"><Icon name="upload" :size="18" />Import files</button>
        <button type="button" class="btn btn-primary" @click="actions.newWorkflow(wid)">New workflow</button>
      </div>
    </div>

    <nav class="flex gap-5 overflow-x-auto border-b border-line" aria-label="Workspace">
      <RouterLink v-for="t in tabs" :key="t" :to="`/workspaces/${wid}/${t}`" class="tab capitalize" :class="current === t && 'tab-on'">{{ t }}</RouterLink>
    </nav>

    <input v-if="!['overview', 'settings'].includes(current)" v-model="query" type="search" class="input sm:!w-72" :placeholder="`Search ${current}`" :aria-label="`Search ${current}`" />

    <template v-if="current === 'overview'">
      <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <RouterLink v-for="[label, n, to] in ([['Sources', sources.length, 'sources'], ['Workflows', workflows.length, 'workflows'], ['Runs', runs.length, 'runs'], ['Exports', exportsList.length, 'exports']] as const)" :key="label" :to="`/workspaces/${wid}/${to}`" class="card p-4">
          <strong class="text-2xl tabular-nums">{{ count(n) }}</strong><div class="text-muted">{{ label }}</div>
        </RouterLink>
      </div>
      <div class="grid gap-3 lg:grid-cols-2">
        <section class="card"><h2 class="px-4 py-3">Latest runs</h2><RunList v-if="runs.length" :runs="runs.slice(0, 5)" /><p v-else class="px-4 pb-4 text-muted">Nothing has run yet.</p></section>
        <section class="card">
          <h2 class="px-4 py-3">Activity</h2>
          <div v-for="a in activity" :key="a.id" class="list-row justify-between"><span class="min-w-0 break-words">{{ a.text }}</span><span class="shrink-0 text-xs text-muted">{{ ago(a.at) }}</span></div>
        </section>
      </div>
    </template>

    <template v-else-if="current === 'sources'">
      <div v-if="sources.length" class="card">
        <div v-for="s in sources" :key="s.id" class="list-row">
          <span class="rounded-lg bg-subtle p-2"><Icon name="file" /></span>
          <RouterLink :to="`/workspaces/${wid}/sources/${s.id}`" class="min-w-0 grow">
            <span class="block truncate font-medium">{{ s.name }}</span>
            <span class="block text-xs text-muted">{{ s.format.toUpperCase() }} · {{ bytes(s.size) }} · {{ plural(s.rowCount, 'row') }} · {{ plural(s.columns.length, 'column') }} · {{ ago(s.updatedAt) }}</span>
          </RouterLink>
          <span class="hidden rounded-md bg-good-bg px-2 py-1 text-xs font-medium text-good sm:inline">Ready</span>
          <Menu :items="actions.sourceMenu(s, () => importing = { replaceId: s.id })" />
        </div>
      </div>
      <Empty v-else icon="upload" title="No files" text="Import CSV or XLSX files to work with."><button type="button" class="btn btn-primary" @click="importing = {}">Import files</button></Empty>
    </template>

    <template v-else-if="current === 'workflows'">
      <div v-if="workflows.length" class="card">
        <div v-for="f in workflows" :key="f.id" class="list-row">
          <span class="rounded-lg bg-subtle p-2"><Icon name="flow" /></span>
          <RouterLink :to="`/workspaces/${wid}/workflows/${f.id}`" class="min-w-0 grow">
            <span class="line-clamp-2 break-words font-medium">{{ f.name }}</span>
            <span class="block truncate text-xs text-muted">{{ plural(f.steps.length, 'step') }} · {{ f.description || ago(f.updatedAt) }}</span>
          </RouterLink>
          <Status :status="lastRun(f.id)" />
          <Menu :items="actions.workflowMenu(f)" />
        </div>
      </div>
      <Empty v-else icon="flow" title="No workflows" text="A workflow is a saved list of steps you can run again on new files."><button type="button" class="btn btn-primary" @click="actions.newWorkflow(wid)">New workflow</button></Empty>
    </template>

    <template v-else-if="current === 'runs'">
      <div v-if="runs.length" class="card"><RunList :runs="runs" /></div>
      <Empty v-else icon="runs" title="No runs yet" />
    </template>

    <template v-else-if="current === 'exports'">
      <div v-if="exportsList.length" class="card">
        <div v-for="e in exportsList" :key="e.id" class="list-row">
          <span class="min-w-0 grow">
            <span class="block truncate font-medium">{{ e.name }}</span>
            <span class="block truncate text-xs text-muted">{{ e.format.toUpperCase() }} · {{ e.workflowName }} · {{ plural(e.rowCount, 'record') }} · {{ ago(e.createdAt) }}</span>
          </span>
          <button type="button" class="btn btn-icon" :aria-label="`Download ${e.name}`" @click="redownload(e)"><Icon name="download" /></button>
          <button type="button" class="btn btn-ghost btn-icon" :aria-label="`Delete ${e.name}`" @click="removeExport(e)"><Icon name="trash" /></button>
        </div>
      </div>
      <Empty v-else icon="download" title="No exports" text="Export from a run's results." />
    </template>

    <div v-else class="card max-w-lg space-y-3 p-4">
      <h2>Manage workspace</h2>
      <div class="flex flex-wrap gap-2">
        <button v-for="item in actions.workspaceMenu(workspace).slice(0, 3)" :key="item.label" type="button" class="btn" @click="item.run">{{ item.label }}</button>
        <button type="button" class="btn btn-danger" @click="remove">Delete workspace and data</button>
      </div>
    </div>

    <ImportDialog v-if="importing" :workspace-id="wid" :replace-id="importing.replaceId" @close="importing = null" />
  </div>
</template>
