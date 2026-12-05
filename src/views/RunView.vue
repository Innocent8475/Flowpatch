<script setup lang="ts">
import { computed, onMounted, ref, shallowRef, watch } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import DataTable from '../components/DataTable.vue'
import Empty from '../components/Empty.vue'
import ExportDialog from '../components/ExportDialog.vue'
import Icon from '../components/Icon.vue'
import Modal from '../components/Modal.vue'
import Select from '../components/Select.vue'
import Status from '../components/Status.vue'
import { attempt } from '../composables/ui'
import { buildFinal } from '../engine/review'
import type { Decision, ResultSet, SetKind, Table } from '../engine/types'
import { useApp } from '../stores/app'
import type { RunResult } from '../types'
import { ago, count, plain } from '../utils'

const props = defineProps<{ wid: string; rid: string }>()
const app = useApp()
const router = useRouter()
const run = computed(() => app.runs.find(r => r.id === props.rid))
const result = shallowRef<RunResult | null>(null)
const loaded = ref(false)
const decisions = ref<RunResult['decisions']>({})
const stepIndex = ref(0)
const tab = ref('')
const selected = ref(new Set<number>())
const record = ref<number | null>(null)
const exporting = ref<null | { selection?: { label: string; set: ResultSet; rows: number[] } }>(null)

onMounted(async () => {
  await attempt(async () => {
    result.value = (await app.getResult(props.rid)) ?? null
    if (result.value) {
      decisions.value = result.value.decisions
      stepIndex.value = result.value.output.steps.length - 1
      const sets = step.value!.sets
      tab.value = (sets.find(s => s.table.rows.length) ?? sets[0])?.key ?? 'final'
    }
  })
  loaded.value = true
})

/** Other finished runs of the same workflow, offered for comparison. */
const comparable = computed(() => app.recentRuns
  .filter(r => r.workflowId === run.value?.workflowId && r.id !== props.rid && (r.status === 'completed' || r.status === 'warnings'))
  .map(r => ({ value: r.id, label: `Run ${r.number} · ${ago(r.startedAt)}` })))
function compareWith(other: string) {
  const a = app.runs.find(r => r.id === other)!
  const [older, newer] = a.number < run.value!.number ? [a.id, props.rid] : [props.rid, a.id]
  router.push(`/workspaces/${props.wid}/compare/${older}/${newer}`)
}
const step = computed(() => result.value?.output.steps[stepIndex.value])
const isLast = computed(() => !!result.value && stepIndex.value === result.value.output.steps.length - 1)
const set = computed(() => step.value?.sets.find(s => s.key === tab.value))
const decisionKey = computed(() => `${step.value?.stepId}:${tab.value}`)
const final = computed<Table>(() => result.value ? buildFinal(result.value.output, decisions.value) : { columns: [], rows: [] })
const table = computed(() => tab.value === 'final' ? final.value : set.value?.table)

watch([tab, stepIndex], () => { selected.value = new Set() })
watch(stepIndex, () => {
  if (tab.value !== 'final' && !set.value) tab.value = step.value?.sets[0]?.key ?? 'final'
})

type Action = [Decision, string]
const actionsByKind: Partial<Record<SetKind, Action[]>> = {
  changed: [['accept', 'Use updated'], ['reject', 'Keep original'], ['exclude', 'Exclude']],
  review: [['accept', 'Accept match'], ['reject', 'Reject match'], ['exclude', 'Exclude']],
  only_left: [['exclude', 'Exclude'], ['resolved', 'Mark resolved']],
  only_right: [['accept', 'Add to final'], ['resolved', 'Mark resolved']],
  matched: [['exclude', 'Exclude']],
  duplicates: [['keep', 'Keep'], ['remove', 'Remove']],
  unique: [['exclude', 'Exclude']],
  invalid: [['exclude', 'Exclude'], ['resolved', 'Mark resolved']],
  valid: [['exclude', 'Exclude']],
}
// Decisions feed the final dataset, which comes from the last step.
const actions = computed<Action[]>(() => {
  if (!isLast.value || !set.value) return []
  // Cells changed by a transformation are already applied; only comparisons offer a choice.
  if (set.value.kind === 'changed' && result.value!.output.finalizer.type !== 'compare') return []
  return actionsByKind[set.value.kind] ?? []
})

async function decide(decision: Decision | null, rows: Iterable<number>) {
  const forSet = { ...decisions.value[decisionKey.value] }
  for (const r of rows) {
    if (decision) forSet[r] = decision
    else delete forSet[r]
  }
  decisions.value = { ...decisions.value, [decisionKey.value]: forSet }
  result.value!.decisions = decisions.value
  await attempt(() => app.saveResult({ id: props.rid, output: result.value!.output, decisions: plain(decisions.value) }))
}

const tiles = computed(() => {
  const r = run.value!, s = r.stats
  const ms = result.value!.output.durationMs
  return [
    ['Input records', r.inputRows], ['Output records', final.value.rows.length],
    ['Matched', s.matched], ['Unmatched', s.unmatched], ['Changed', s.changed], ['Need review', s.review],
    ['Duplicates', s.duplicates], ['Invalid', s.invalid],
    ['Duration', ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`],
  ].filter(([, v]) => v !== undefined) as [string, number | string][]
})

const recordRows = computed(() => {
  if (record.value === null || !table.value) return []
  const r = record.value, s = set.value
  return table.value.columns.map((name, c) => ({
    name,
    before: s?.before?.[r]?.[c] ?? table.value!.rows[r]?.[c] ?? '',
    after: table.value!.rows[r]?.[c] ?? '',
    marked: s?.marks?.[r]?.includes(c) ?? false,
  }))
})

function exportSelected() {
  exporting.value = { selection: { label: `Selected from ${set.value!.label}`, set: set.value!, rows: [...selected.value].sort((a, b) => a - b) } }
}
</script>

<template>
  <p v-if="!loaded" class="text-muted">Loading results…</p>
  <Empty v-else-if="!run" icon="runs" title="Run not found"><RouterLink :to="`/workspaces/${wid}/runs`" class="btn">Back to runs</RouterLink></Empty>
  <div v-else class="space-y-4">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div class="min-w-0">
        <RouterLink :to="`/workspaces/${wid}/runs`" class="text-xs text-muted">Runs</RouterLink>
        <h1 class="break-words">{{ run.workflowName }}</h1>
        <p class="flex flex-wrap items-center gap-2 text-muted">Run {{ run.number }} · {{ new Date(run.startedAt).toLocaleString('en-GB') }}<Status :status="run.status" /></p>
        <p class="text-xs text-muted">Inputs: {{ run.inputs.map(i => `${i.name} (${count(i.rows)})`).join(', ') }}</p>
      </div>
      <div class="flex flex-wrap gap-2">
        <Select v-if="result && comparable.length" class="w-48" label="Compare with" placeholder="Compare with…" :options="comparable" @change="compareWith($event)" />
        <RouterLink :to="`/workspaces/${wid}/workflows/${run.workflowId}`" class="btn">Edit workflow</RouterLink>
        <button v-if="result" type="button" class="btn btn-primary" @click="exporting = {}"><Icon name="download" :size="18" />Export</button>
      </div>
    </div>

    <p v-if="run.error" class="rounded-lg bg-bad-bg px-3 py-2 text-bad">{{ run.error }}</p>
    <p v-for="w in run.warnings" :key="w" class="rounded-lg bg-warn-bg px-3 py-2 text-warn">{{ w }}</p>

    <template v-if="result && step">
      <dl class="grid grid-cols-3 gap-2 lg:grid-cols-[repeat(auto-fit,minmax(8rem,1fr))]">
        <div v-for="[label, value] in tiles" :key="label" class="card px-3 py-2.5 sm:px-4">
          <dt class="text-xs text-muted">{{ label }}</dt><dd class="text-lg font-bold tabular-nums">{{ typeof value === 'number' ? count(value) : value }}</dd>
        </div>
      </dl>

      <div v-if="result.output.steps.length > 1" class="max-w-sm"><span class="label">Step</span>
        <Select v-model="stepIndex" label="Step" :options="result.output.steps.map((s, i) => ({ value: i, label: `${i + 1}. ${s.name} (${count(s.inputRows)} in, ${count(s.outputRows)} out)` }))" />
      </div>

      <nav class="flex gap-5 overflow-x-auto border-b border-line">
        <button v-for="s in step.sets" :key="s.key" type="button" class="tab" :class="tab === s.key && 'tab-on'" @click="tab = s.key">{{ s.label }} <span class="text-xs">{{ count(s.table.rows.length) }}</span></button>
        <button v-if="isLast" type="button" class="tab" :class="tab === 'final' && 'tab-on'" @click="tab = 'final'">Final dataset <span class="text-xs">{{ count(final.rows.length) }}</span></button>
      </nav>

      <div v-if="set" class="flex flex-wrap items-center gap-2">
        <template v-if="selected.size">
          <strong>{{ count(selected.size) }} selected</strong>
          <button v-for="[d, label] in actions" :key="d" type="button" class="btn" @click="decide(d, selected)">{{ label }}</button>
          <button v-if="actions.length" type="button" class="btn btn-ghost" @click="decide(null, selected)">Clear decision</button>
          <button type="button" class="btn" @click="exportSelected">Export selected</button>
        </template>
        <p v-else class="text-muted">
          <template v-if="actions.length">Select rows to review them, or open one to compare. Source files are never modified.</template>
          <template v-else-if="!isLast">Earlier step: view only. Review applies to the last step.</template>
        </p>
      </div>
      <p v-else-if="tab === 'final'" class="text-muted">Original data plus the changes you accepted. Unreviewed rows stay as they were.</p>

      <DataTable
        v-if="table" :key="`${stepIndex}:${tab}`" v-model:selected="selected" :table="table" clickable
        :marks="set?.marks" :before="set?.before" :notes="set?.notes" :selectable="!!set"
        :decisions="actions.length ? decisions[decisionKey] ?? {} : undefined"
        @open="record = $event"
      />
    </template>
    <Empty v-else-if="!run.error" icon="runs" title="No results stored" text="This run was cancelled or its results were removed." />

    <Modal v-if="record !== null" :title="`${set?.label ?? 'Record'} · row ${record + 1}`" wide @close="record = null">
      <p v-if="set?.notes?.[record]" class="mb-3 text-muted">{{ set.notes[record] }}</p>
      <div class="overflow-x-auto">
        <table class="w-full text-left">
          <thead class="text-xs text-muted"><tr><th class="py-2 pr-3">Field</th><th class="px-3">{{ set?.before ? 'Original' : 'Value' }}</th><th v-if="set?.before" class="px-3">Updated</th></tr></thead>
          <tbody>
            <tr v-for="f in recordRows" :key="f.name" class="border-t border-line align-top">
              <th class="py-2 pr-3 font-medium">{{ f.name }}</th>
              <td class="whitespace-pre-wrap break-all px-3 py-2" :class="f.marked && !set?.before && 'bg-warn-bg text-warn'">{{ f.before || '—' }}</td>
              <td v-if="set?.before" class="whitespace-pre-wrap break-all px-3 py-2" :class="f.marked && 'bg-warn-bg font-semibold text-warn'">{{ f.after || '—' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <template v-if="actions.length" #footer>
        <button v-for="[d, label] in actions" :key="d" type="button" class="btn" :class="decisions[decisionKey]?.[record] === d && 'btn-primary'" @click="decide(d, [record!])">{{ label }}</button>
      </template>
    </Modal>

    <ExportDialog v-if="exporting && result" :run="run" :result="result" :final="final" :selection="exporting.selection" @close="exporting = null" />
  </div>
</template>
