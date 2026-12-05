<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { RouterLink } from 'vue-router'
import DataTable from '../components/DataTable.vue'
import Empty from '../components/Empty.vue'
import ImportDialog from '../components/ImportDialog.vue'
import Menu from '../components/Menu.vue'
import Modal from '../components/Modal.vue'
import Select from '../components/Select.vue'
import { useActions } from '../composables/actions'
import { attempt } from '../composables/ui'
import type { DatasetProfile } from '../engine/profile'
import { Cancelled, engine, type Job } from '../services/engine'
import { useApp } from '../stores/app'
import type { ColumnType, Table } from '../types'
import { bytes, count, plain, plural } from '../utils'

const props = defineProps<{ wid: string; sid: string }>()
const app = useApp()
const { sourceMenu } = useActions()

const source = computed(() => app.sources.find(s => s.id === props.sid))
const table = shallowRef<Table | null>(null)
const profile = shallowRef<DatasetProfile | null>(null)
const tab = ref<'data' | 'profile'>('data')
const column = ref(0)
const replacing = ref(false)
const record = ref<number | null>(null)
const error = ref('')
let job: Job<DatasetProfile> | null = null

async function analyse() {
  const s = source.value
  if (!s || !table.value) return
  job?.cancel()
  const mine = engine.profile(table.value, app.settings.dayFirst, plain(s.typeOverrides))
  job = mine
  try { profile.value = await mine.promise } catch (e) { if (!(e instanceof Cancelled)) error.value = (e as Error).message }
}

watch(() => source.value && source.value.rowCount + ':' + source.value.columns.join() + ':' + source.value.size, async () => {
  if (!source.value) return
  try {
    table.value = await app.getTable(props.sid)
    await analyse()
  } catch (e) { error.value = (e as Error).message }
}, { immediate: true })
onBeforeUnmount(() => job?.cancel())

const types = computed(() => Object.fromEntries((profile.value?.columns ?? []).map(c => [c.name, c.type])))
const selected = computed(() => profile.value?.columns[Math.min(column.value, profile.value.columns.length - 1)])
const issues = computed(() => (profile.value?.columns ?? []).flatMap((c, i) => c.warnings.map(text => ({ i, name: c.name, text }))))
const allTypes: ColumnType[] = ['text', 'integer', 'decimal', 'date', 'boolean', 'email', 'currency', 'unknown']

async function override(value: string) {
  const s = source.value!, name = selected.value!.name
  const typeOverrides = { ...s.typeOverrides }
  if (value) typeOverrides[name] = value as ColumnType
  else delete typeOverrides[name]
  await attempt(async () => { await app.updateSource({ ...s, typeOverrides }); await analyse() })
}
</script>

<template>
  <Empty v-if="!source" icon="file" title="Source not found"><RouterLink :to="`/workspaces/${wid}/sources`" class="btn">Back to sources</RouterLink></Empty>
  <div v-else class="space-y-4">
    <div class="flex items-start justify-between gap-3">
      <div class="min-w-0">
        <RouterLink :to="`/workspaces/${wid}/sources`" class="text-xs text-muted">Sources</RouterLink>
        <h1 class="break-words">{{ source.name }}</h1>
        <p class="text-muted">{{ plural(source.rowCount, 'row') }} · {{ plural(source.columns.length, 'column') }} · {{ bytes(source.size) }}<span v-if="source.options.sheet"> · sheet “{{ source.options.sheet }}”</span></p>
      </div>
      <Menu :items="sourceMenu(source, () => replacing = true).slice(1)" />
    </div>
    <nav class="flex gap-5 border-b border-line">
      <button type="button" class="tab" :class="tab === 'data' && 'tab-on'" @click="tab = 'data'">Data</button>
      <button type="button" class="tab" :class="tab === 'profile' && 'tab-on'" @click="tab = 'profile'">Profile<span v-if="issues.length"> ({{ issues.length }})</span></button>
    </nav>
    <p v-if="error" class="card p-4 text-bad">{{ error }}</p>
    <p v-else-if="!table" class="text-muted">Loading data…</p>

    <DataTable v-else-if="tab === 'data'" :table="table" :types="types" clickable @open="record = $event" />

    <p v-else-if="!profile" class="text-muted">Analysing columns…</p>
    <div v-else class="space-y-3">
      <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div v-for="[label, value] in ([['Rows', profile.rows], ['Columns', profile.columns.length], ['Duplicate rows', profile.duplicateRows], ['Empty cells', profile.columns.reduce((a, c) => a + c.empty, 0)]] as const)" :key="label" class="card p-4">
          <strong class="text-xl tabular-nums">{{ count(value) }}</strong><div class="text-muted">{{ label }}</div>
        </div>
      </div>
      <div class="grid items-start gap-3 lg:grid-cols-[16rem_1fr]">
        <div class="card max-h-96 overflow-auto p-1">
          <button v-for="(c, i) in profile.columns" :key="c.name" type="button" class="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left hover:bg-subtle" :class="column === i && 'bg-subtle font-semibold'" @click="column = i">
            <span class="truncate">{{ c.name }}</span>
            <span class="shrink-0 text-xs" :class="c.warnings.length ? 'text-warn' : 'text-muted'">{{ c.type }}</span>
          </button>
        </div>
        <section v-if="selected" class="card space-y-4 p-4">
          <div class="flex flex-wrap items-end justify-between gap-3">
            <h2>{{ selected.name }}</h2>
            <div class="w-44"><span class="label">Type</span>
              <Select
                label="Column type" :model-value="source.typeOverrides[selected.name] ?? ''" @change="override"
                :options="[{ value: '', label: `Auto (${selected.detectedType})` }, ...allTypes.map(t => ({ value: t as string, label: t }))]"
              />
            </div>
          </div>
          <dl class="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div v-for="[label, value] in ([['Non-empty', selected.filled], ['Empty', selected.empty], ['Unique', selected.unique], ['Duplicate', selected.duplicates], ['Invalid', selected.invalid], ['Minimum', selected.min], ['Maximum', selected.max]] as const)" :key="label" v-show="value !== undefined">
              <dt class="text-xs text-muted">{{ label }}</dt><dd class="font-semibold tabular-nums">{{ value }}</dd>
            </div>
          </dl>
          <div>
            <h3 class="label">Common values</h3>
            <div v-for="v in selected.common" :key="v.value" class="flex justify-between gap-3 border-t border-line py-1.5"><span class="truncate whitespace-pre">{{ v.value }}</span><span class="text-muted">{{ count(v.count) }}</span></div>
          </div>
          <p v-if="selected.invalidSamples.length" class="text-bad">Invalid examples: {{ selected.invalidSamples.join(' · ') }}</p>
        </section>
      </div>
      <section class="card">
        <h2 class="px-4 py-3">Issues detected</h2>
        <button v-for="(issue, n) in issues" :key="n" type="button" class="list-row w-full text-left hover:bg-subtle" @click="column = issue.i">
          <strong class="w-32 shrink-0 truncate">{{ issue.name }}</strong><span>{{ issue.text }}</span>
        </button>
        <p v-if="!issues.length" class="px-4 pb-4 text-muted">No problems found.</p>
      </section>
    </div>

    <Modal v-if="record !== null && table" :title="`Row ${record + 1}`" @close="record = null">
      <dl><div v-for="(c, i) in table.columns" :key="c" class="grid grid-cols-3 gap-3 border-b border-line py-2"><dt class="text-muted">{{ c }}</dt><dd class="col-span-2 whitespace-pre-wrap break-words">{{ table.rows[record]![i] || '—' }}</dd></div></dl>
    </Modal>
    <ImportDialog v-if="replacing" :workspace-id="wid" :replace-id="sid" @close="replacing = false" />
  </div>
</template>
