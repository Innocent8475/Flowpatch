<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { onBeforeRouteLeave, RouterLink, useRouter } from 'vue-router'
import Empty from '../components/Empty.vue'
import Icon from '../components/Icon.vue'
import Menu from '../components/Menu.vue'
import Modal from '../components/Modal.vue'
import StepConfig from '../components/StepConfig.vue'
import { useActions } from '../composables/actions'
import { usePointerSort } from '../composables/sort'
import { attempt, toast } from '../composables/ui'
import { getOperation, operations } from '../engine/registry'
import { runWorkflow } from '../engine/run'
import { useApp } from '../stores/app'
import { makeStep } from '../templates'
import type { EngineStep } from '../types'
import { plain, uid } from '../utils'

const props = defineProps<{ wid: string; fid: string }>()
const app = useApp()
const router = useRouter()
const { workflowMenu } = useActions()

const workflow = computed(() => app.workflows.find(f => f.id === props.fid))
const steps = ref<EngineStep[]>(plain(workflow.value?.steps ?? []))
const selectedId = ref(steps.value[0]?.id ?? '')
const selected = computed(() => steps.value.find(s => s.id === selectedId.value))
const selectedIndex = computed(() => steps.value.findIndex(s => s.id === selectedId.value))
const sources = computed(() => app.sources.filter(s => s.workspaceId === props.wid))
const picking = ref(false)

// Autosave, flushed before running or leaving.
let timer = 0
async function flush() {
  if (!timer) return
  clearTimeout(timer)
  timer = 0
  if (workflow.value) await app.updateWorkflow({ ...workflow.value, steps: plain(steps.value) })
}
watch(steps, () => {
  clearTimeout(timer)
  timer = window.setTimeout(() => attempt(flush), 400)
}, { deep: true })
onBeforeRouteLeave(() => attempt(flush))
onBeforeUnmount(() => { attempt(flush) })

const categories = [...new Set(operations.map(o => o.category))]

function add(operation: string) {
  const step = makeStep(operation, steps.value.length)
  steps.value.push(step)
  selectedId.value = step.id
  picking.value = false
}
function move(i: number, by: number) {
  const [s] = steps.value.splice(i, 1)
  steps.value.splice(i + by, 0, s!)
}
const { start: dragStep } = usePointerSort('data-step', (from, to) => {
  const [s] = steps.value.splice(from, 1)
  steps.value.splice(to, 0, s!)
})
function duplicate(i: number) {
  const copy = { ...plain(steps.value[i]!), id: uid() }
  steps.value.splice(i + 1, 0, copy)
  selectedId.value = copy.id
}
function remove(i: number) {
  steps.value.splice(i, 1)
  selectedId.value = steps.value[Math.min(i, steps.value.length - 1)]?.id ?? ''
}

/**
 * Column names available to the selected step. Earlier steps run on empty tables,
 * which yields their output columns without loading any data.
 */
const columns = computed<Record<string, string[]>>(() => {
  const step = selected.value
  if (!step) return {}
  let previous: string[] = []
  const before = steps.value.slice(0, selectedIndex.value).filter(s => s.enabled)
  if (before.length) {
    try {
      previous = runWorkflow(before, sources.value.map(s => ({ id: s.id, name: s.name, table: { columns: [...s.columns], rows: [] } })), { dayFirst: app.settings.dayFirst }).output.columns
    } catch { /* an earlier step is not configured yet */ }
  }
  return Object.fromEntries(getOperation(step.operation).fields.filter(f => f.type === 'input').map(f => {
    const ref = step.config[f.key]
    return [f.key, ref === 'previous' ? previous : sources.value.find(s => s.id === ref)?.columns ?? []]
  }))
})

const running = computed(() => app.active?.workflowId === props.fid ? app.active : null)

async function run() {
  await attempt(async () => {
    await flush()
    const result = await app.runWorkflow(props.fid)
    if (result.status === 'failed') toast(result.error ?? 'Run failed', true)
    else if (result.status === 'cancelled') toast('Run cancelled')
    // Only follow the result if the person is still on this page.
    else if (!app.settings.openResults) toast(`Run ${result.number} finished`)
    else if (router.currentRoute.value.params.fid === props.fid) await router.push(`/workspaces/${props.wid}/runs/${result.id}`)
  })
}

const lastError = computed(() => {
  const r = app.recentRuns.find(r => r.workflowId === props.fid)
  return r?.status === 'failed' ? r.error : ''
})
</script>

<template>
  <Empty v-if="!workflow" icon="flow" title="Workflow not found"><RouterLink :to="`/workspaces/${wid}/workflows`" class="btn">Back to workflows</RouterLink></Empty>
  <div v-else class="space-y-4">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div class="min-w-0">
        <RouterLink :to="`/workspaces/${wid}/workflows`" class="text-xs text-muted">Workflows</RouterLink>
        <h1 class="break-words">{{ workflow.name }}</h1>
        <p class="text-muted">{{ workflow.description || 'Changes save automatically.' }}</p>
      </div>
      <div class="flex items-center gap-2">
        <Menu :items="workflowMenu(workflow).slice(0, 2)" />
        <button type="button" class="btn btn-primary" :disabled="!!app.active || !steps.some(s => s.enabled)" @click="run"><Icon name="play" :size="18" />Run</button>
      </div>
    </div>

    <div v-if="running" class="card flex items-center gap-3 p-3" role="status">
      <div class="min-w-0 grow">
        <div class="mb-1 truncate">{{ running.label || 'Processing' }}</div>
        <progress class="h-1.5 w-full accent-current" :value="running.progress" max="1" />
      </div>
      <button type="button" class="btn" @click="running.cancel()">Cancel</button>
    </div>
    <p v-if="lastError && !running" class="rounded-lg bg-bad-bg px-3 py-2 text-bad">Last run failed. {{ lastError }}</p>
    <p v-if="!sources.length" class="rounded-lg bg-warn-bg px-3 py-2 text-warn">This workspace has no files yet. <RouterLink :to="`/workspaces/${wid}/sources`" class="font-semibold underline">Import files</RouterLink></p>

    <div class="grid items-start gap-3 lg:grid-cols-[15rem_minmax(0,1fr)] xl:grid-cols-[15rem_minmax(0,1fr)_22rem]">
      <aside class="card hidden max-h-[75dvh] overflow-auto p-2 lg:block xl:row-span-1">
        <template v-for="cat in categories" :key="cat">
          <h2 class="label !mb-1 mt-2 px-2">{{ cat }}</h2>
          <button v-for="o in operations.filter(o => o.category === cat)" :key="o.id" type="button" class="block w-full rounded-lg px-2 py-1.5 text-left hover:bg-subtle" :title="o.description" @click="add(o.id)">{{ o.name }}</button>
        </template>
      </aside>

      <ol class="min-w-0 space-y-2" aria-label="Steps">
        <template v-for="(s, i) in steps" :key="s.id">
          <li v-if="i" class="flex justify-center text-muted" aria-hidden="true"><Icon name="down" :size="16" /></li>
          <li class="card flex items-center gap-2 p-2 data-[over]:!border-dashed data-[over]:!border-ink data-[over]:bg-subtle" :class="selectedId === s.id && '!border-ink'" :data-step="i">
            <button type="button" class="cursor-grab touch-none px-0.5 text-muted" :aria-label="`Drag ${s.name} to reorder`" @pointerdown="dragStep($event, i)"><Icon name="menu" :size="18" /></button>
            <input v-model="s.enabled" type="checkbox" class="ml-1" :aria-label="`Enable ${s.name}`" />
            <button type="button" class="min-w-0 grow px-1 py-1 text-left" :class="!s.enabled && 'opacity-45'" @click="selectedId = s.id">
              <span class="block truncate font-medium">{{ i + 1 }}. {{ s.name }}</span>
              <span class="block truncate text-xs text-muted">{{ getOperation(s.operation).category }}</span>
            </button>
            <button type="button" class="btn btn-ghost btn-icon" :disabled="i === 0" aria-label="Move up" @click="move(i, -1)"><Icon name="up" :size="18" /></button>
            <button type="button" class="btn btn-ghost btn-icon" :disabled="i === steps.length - 1" aria-label="Move down" @click="move(i, 1)"><Icon name="down" :size="18" /></button>
            <Menu :items="[{ label: 'Duplicate', run: () => duplicate(i) }, { label: 'Delete', danger: true, run: () => remove(i) }]" />
          </li>
        </template>
        <li><button type="button" class="btn w-full border-dashed" @click="picking = true"><Icon name="add" :size="18" />Add step</button></li>
      </ol>

      <section class="card min-w-0 p-4 lg:col-start-2 xl:col-start-3" aria-label="Step settings">
        <StepConfig v-if="selected" :key="selected.id" :step="selected" :sources="sources" :first="selectedIndex === 0" :columns="columns" />
        <p v-else class="text-muted">Add or select a step to configure it.</p>
      </section>
    </div>

    <Modal v-if="picking" title="Add step" @close="picking = false">
      <template v-for="cat in categories" :key="cat">
        <h3 class="label mt-3">{{ cat }}</h3>
        <button v-for="o in operations.filter(o => o.category === cat)" :key="o.id" type="button" class="block w-full rounded-lg px-3 py-2 text-left hover:bg-subtle" @click="add(o.id)">
          <span class="block font-medium">{{ o.name }}</span><span class="block text-xs text-muted">{{ o.description }}</span>
        </button>
      </template>
    </Modal>
  </div>
</template>
