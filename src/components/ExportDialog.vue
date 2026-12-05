<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import type { ExportSheet } from '../engine/export'
import type { ResultSet, Table } from '../engine/types'
import { toast } from '../composables/ui'
import { engine } from '../services/engine'
import { useApp } from '../stores/app'
import type { RunResult, WorkflowRun } from '../types'
import { count, download } from '../utils'
import Modal from './Modal.vue'
import Select from './Select.vue'

const props = defineProps<{
  run: WorkflowRun
  result: RunResult
  final: Table
  /** When set, only these rows are exported. */
  selection?: { label: string; set: ResultSet; rows: number[] }
}>()
const emit = defineEmits<{ close: [] }>()
const app = useApp()

const last = computed(() => props.result.output.steps.at(-1)!)
const issueText = (set: ResultSet, i: number) =>
  [set.notes?.[i], props.result.decisions[`${last.value.stepId}:${set.key}`]?.[i]].filter(Boolean).join(' · ')

const categories = computed(() => {
  if (props.selection) return [{ key: 'selection', label: props.selection.label, table: props.selection.set.table, set: props.selection.set, rows: props.selection.rows }]
  return [
    { key: 'final', label: 'Final dataset (after review)', table: props.final, set: undefined, rows: undefined },
    ...last.value.sets.filter(s => s.kind !== 'output' && s.table.rows.length).map(s => ({ key: s.key, label: s.label, table: s.table, set: s, rows: undefined })),
  ]
})

const slug = props.run.workflowName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'export'
const form = reactive({
  name: `${slug}-run-${props.run.number}${props.selection ? '-selected' : ''}`,
  format: app.settings.exportFormat,
  picked: [categories.value[0]!.key],
  sheetNames: {} as Record<string, string>,
  columns: [] as string[],
  notes: app.settings.exportNotes,
  metadata: false,
  summary: false,
})
const busy = ref(false)
watch(() => form.format, f => { if (f === 'csv') form.picked = form.picked.slice(0, 1) })

const chosen = computed(() => categories.value.filter(c => form.picked.includes(c.key)))
const allColumns = computed(() => [...new Set(chosen.value.flatMap(c => c.table.columns))])
watch(() => allColumns.value.join('\u0001'), () => { form.columns = [...allColumns.value] }, { immediate: true })
const total = computed(() => chosen.value.reduce((a, c) => a + (c.rows?.length ?? c.table.rows.length), 0))

function pick(key: string) {
  if (form.format === 'csv') form.picked = [key]
  else form.picked = form.picked.includes(key) ? form.picked.filter(k => k !== key) : [...form.picked, key]
}

function sheetFor(c: (typeof categories.value)[number]): Table {
  const idx = c.table.columns.map((_, i) => i).filter(i => form.columns.includes(c.table.columns[i]!))
  const rows = c.rows ?? c.table.rows.map((_, i) => i)
  const explain = form.notes && c.set && (c.set.notes || props.result.decisions[`${last.value.stepId}:${c.set.key}`])
  return {
    columns: [...idx.map(i => c.table.columns[i]!), ...(explain ? ['issue'] : [])],
    rows: rows.map(r => [...idx.map(i => c.table.rows[r]![i]!), ...(explain ? [issueText(c.set!, r)] : [])]),
  }
}

async function create() {
  busy.value = true
  try {
    const sheets: ExportSheet[] = chosen.value.map(c => ({ name: form.sheetNames[c.key] || c.label.replace(/ \(.*/, ''), table: sheetFor(c) }))
    if (form.format === 'xlsx' && form.summary) {
      const rows: string[][] = [['Input records', String(props.run.inputRows)], ['Final records', String(props.final.rows.length)]]
      for (const step of props.result.output.steps)
        for (const [k, v] of Object.entries(step.stats)) rows.push([`${step.name}: ${k}`, String(v)])
      sheets.push({ name: 'Summary', table: { columns: ['measure', 'value'], rows } })
    }
    if (form.format === 'xlsx' && form.metadata)
      sheets.push({ name: 'Processing info', table: { columns: ['field', 'value'], rows: [
        ['Workflow', props.run.workflowName], ['Run', String(props.run.number)], ['Started', props.run.startedAt],
        ['Inputs', props.run.inputs.map(i => `${i.name} (${i.rows} rows)`).join(', ')],
        ['Steps', props.result.output.steps.map(s => s.name).join(' → ')],
      ] } })
    const data = await engine.export(form.format, sheets, { delimiter: app.settings.csvDelimiter, bom: app.settings.csvBom, guard: app.settings.guardFormulas }).promise
    const name = `${form.name.trim().replace(/[\\/:*?"<>|]/g, '-') || 'export'}.${form.format}`
    const blob = new Blob([data], { type: form.format === 'csv' ? 'text/csv;charset=utf-8' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
    download(blob, name)
    await app.addExport({ workspaceId: props.run.workspaceId, runId: props.run.id, workflowName: props.run.workflowName, name, format: form.format, rowCount: total.value }, blob)
    toast(`${name} exported`)
    emit('close')
  } catch (e) {
    toast((e as Error).message, true)
  }
  busy.value = false
}
</script>

<template>
  <Modal title="Export" @close="emit('close')">
    <div class="space-y-4">
      <div class="grid grid-cols-3 gap-2">
        <label class="col-span-2"><span class="label">File name</span><input v-model="form.name" class="input" /></label>
        <div><span class="label">Format</span><Select v-model="form.format" label="Format" :options="[{ value: 'xlsx', label: 'XLSX' }, { value: 'csv', label: 'CSV' }]" /></div>
      </div>
      <fieldset>
        <legend class="label">{{ form.format === 'csv' ? 'Include (CSV holds one)' : 'Include (one sheet each)' }}</legend>
        <div v-for="c in categories" :key="c.key" class="flex items-center gap-2 py-1">
          <label class="flex min-w-0 grow items-center gap-2">
            <input :type="form.format === 'csv' ? 'radio' : 'checkbox'" :checked="form.picked.includes(c.key)" @change="pick(c.key)" />
            <span class="truncate">{{ c.label }}</span><span class="text-muted">{{ count(c.rows?.length ?? c.table.rows.length) }}</span>
          </label>
          <input v-if="form.format === 'xlsx' && form.picked.includes(c.key)" v-model="form.sheetNames[c.key]" class="input !w-36" :placeholder="c.label.replace(/ \(.*/, '')" maxlength="31" :aria-label="`Sheet name for ${c.label}`" />
        </div>
      </fieldset>
      <details>
        <summary class="cursor-pointer font-medium">Columns ({{ form.columns.length }} of {{ allColumns.length }})</summary>
        <label v-for="c in allColumns" :key="c" class="flex items-center gap-2 py-1"><input v-model="form.columns" type="checkbox" :value="c" />{{ c }}</label>
      </details>
      <div class="space-y-1">
        <label class="flex items-center gap-2"><input v-model="form.notes" type="checkbox" />Issue explanations and review decisions</label>
        <label v-if="form.format === 'xlsx'" class="flex items-center gap-2"><input v-model="form.summary" type="checkbox" />Summary report sheet</label>
        <label v-if="form.format === 'xlsx'" class="flex items-center gap-2"><input v-model="form.metadata" type="checkbox" />Processing information sheet</label>
        <p v-if="form.format === 'csv' && app.settings.guardFormulas" class="text-xs text-muted">Text that a spreadsheet would run as a formula is prefixed with an apostrophe.</p>
      </div>
    </div>
    <template #footer>
      <button type="button" class="btn" @click="emit('close')">Cancel</button>
      <button type="button" class="btn btn-primary" :disabled="busy || !chosen.length || !form.columns.length" @click="create">{{ busy ? 'Exporting…' : 'Download' }}</button>
    </template>
  </Modal>
</template>
