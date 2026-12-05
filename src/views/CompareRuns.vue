<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { RouterLink } from 'vue-router'
import DataTable from '../components/DataTable.vue'
import Empty from '../components/Empty.vue'
import { buildFinal, runComparison } from '../engine/review'
import type { Stats } from '../engine/types'
import { Cancelled, engine, type Job } from '../services/engine'
import { useApp } from '../stores/app'
import type { RunOutput, Table } from '../types'
import { count, plain } from '../utils'

const props = defineProps<{ wid: string; older: string; newer: string }>()
const app = useApp()
const a = computed(() => app.runs.find(r => r.id === props.older))
const b = computed(() => app.runs.find(r => r.id === props.newer))

const tables = shallowRef<[Table, Table] | null>(null)
const output = shallowRef<RunOutput | null>(null)
const keys = ref<string[]>([])
const tab = ref('only_right')
const error = ref('')
const busy = ref(true)
let job: Job<RunOutput> | null = null

const shared = computed(() => tables.value ? tables.value[1].columns.filter(c => tables.value![0].columns.includes(c)) : [])
const labels: Record<string, string> = { only_right: 'New records', only_left: 'Removed records', changed: 'Changed values', matched: 'Unchanged' }
const sets = computed(() => Object.keys(labels).map(k => output.value?.steps[0]?.sets.find(s => s.key === k)).filter(s => !!s))
const set = computed(() => sets.value.find(s => s.key === tab.value))

async function compare() {
  if (!tables.value || !keys.value.length) return
  job?.cancel()
  busy.value = true
  error.value = ''
  const request = runComparison(tables.value[0], tables.value[1], plain(keys.value))
  const mine = engine.run(request.steps, request.inputs, { dayFirst: app.settings.dayFirst }, () => {})
  job = mine
  try {
    output.value = await mine.promise
  } catch (e) {
    if (e instanceof Cancelled) return
    error.value = (e as Error).message
  }
  busy.value = false
}

function toggleKey(column: string) {
  keys.value = keys.value.includes(column) ? keys.value.filter(k => k !== column) : [...keys.value, column]
  if (!keys.value.length) output.value = null
  compare()
}

onMounted(async () => {
  try {
    const [x, y] = await Promise.all([app.getResult(props.older), app.getResult(props.newer)])
    if (!x || !y) throw new Error('One of these runs has no stored results.')
    tables.value = [buildFinal(x.output, x.decisions), buildFinal(y.output, y.decisions)]
    if (!shared.value.length) throw new Error('These runs have no column in common.')
    keys.value = [shared.value[0]!]
    await compare()
  } catch (e) {
    error.value = (e as Error).message
    busy.value = false
  }
})
onBeforeUnmount(() => job?.cancel())

const measures = computed(() => {
  if (!a.value || !b.value) return []
  const rows: [string, number, number][] = [['Output records', a.value.outputRows, b.value.outputRows]]
  const names: Record<keyof Stats, string> = { matched: 'Matched', unmatched: 'Unmatched', changed: 'Changed', duplicates: 'Duplicates', invalid: 'Invalid', review: 'Need review' }
  for (const [key, label] of Object.entries(names) as [keyof Stats, string][])
    if (a.value.stats[key] !== undefined || b.value.stats[key] !== undefined) rows.push([label, a.value.stats[key] ?? 0, b.value.stats[key] ?? 0])
  return rows
})
</script>

<template>
  <Empty v-if="!a || !b" icon="runs" title="Run not found"><RouterLink :to="`/workspaces/${wid}/runs`" class="btn">Back to runs</RouterLink></Empty>
  <div v-else class="space-y-4">
    <div>
      <RouterLink :to="`/workspaces/${wid}/runs/${b.id}`" class="text-xs text-muted">Back to run {{ b.number }}</RouterLink>
      <h1 class="break-words">Run {{ a.number }} → Run {{ b.number }}</h1>
      <p class="text-muted">{{ b.workflowName }} · compares the final datasets, including review decisions.</p>
    </div>

    <div class="card overflow-x-auto">
      <table class="w-full text-left">
        <thead class="text-xs text-muted"><tr><th class="px-4 py-2">Measure</th><th class="px-3">Run {{ a.number }}</th><th class="px-3">Run {{ b.number }}</th><th class="px-3">Difference</th></tr></thead>
        <tbody>
          <tr v-for="[label, x, y] in measures" :key="label" class="border-t border-line tabular-nums">
            <th class="px-4 py-2 font-medium">{{ label }}</th><td class="px-3">{{ count(x) }}</td><td class="px-3">{{ count(y) }}</td><td class="px-3 font-semibold">{{ y > x ? '+' : '' }}{{ count(y - x) }}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <fieldset v-if="shared.length">
      <legend class="label">Match records on</legend>
      <div class="flex flex-wrap gap-2">
        <button v-for="c in shared" :key="c" type="button" class="btn" :class="keys.includes(c) && 'btn-primary'" :aria-pressed="keys.includes(c)" @click="toggleKey(c)">{{ c }}</button>
      </div>
    </fieldset>

    <p v-if="error" class="rounded-lg bg-bad-bg px-3 py-2 text-bad">{{ error }}</p>
    <p v-else-if="busy" class="text-muted">Comparing…</p>
    <p v-else-if="!keys.length" class="text-muted">Choose at least one column.</p>
    <template v-else-if="set">
      <p v-for="w in output?.warnings" :key="w" class="rounded-lg bg-warn-bg px-3 py-2 text-warn">{{ w }}</p>
      <nav class="flex gap-5 overflow-x-auto border-b border-line">
        <button v-for="s in sets" :key="s.key" type="button" class="tab" :class="tab === s.key && 'tab-on'" @click="tab = s.key">{{ labels[s.key] }} <span class="text-xs">{{ count(s.table.rows.length) }}</span></button>
      </nav>
      <DataTable :key="tab" :table="set.table" :marks="set.marks" :before="set.before" :notes="set.notes" />
    </template>
  </div>
</template>
