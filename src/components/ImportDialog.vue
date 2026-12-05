<script setup lang="ts">
import { computed, reactive, ref, shallowRef } from 'vue'
import { formatOf, type ParsedFile } from '../engine/parse'
import { profileTable, type DatasetProfile } from '../engine/profile'
import { toast } from '../composables/ui'
import { Cancelled, engine, type Job } from '../services/engine'
import { useApp } from '../stores/app'
import { bytes, count, plural } from '../utils'
import Icon from './Icon.vue'
import Modal from './Modal.vue'
import Select from './Select.vue'

const delimiters = [
  { value: '', label: 'Auto' }, { value: ',', label: 'Comma' }, { value: ';', label: 'Semicolon' },
  { value: '\t', label: 'Tab' }, { value: '|', label: 'Pipe' },
]
const encodings = [{ value: 'utf-8', label: 'UTF-8' }, { value: 'windows-1252', label: 'Windows-1252' }, { value: 'utf-16le', label: 'UTF-16' }]

const props = defineProps<{ workspaceId: string; replaceId?: string }>()
const emit = defineEmits<{ close: [] }>()
const app = useApp()

const queue = ref<File[]>([])
const rejected = ref<string[]>([])
const index = ref(0)
const parsed = shallowRef<ParsedFile | null>(null)
const profile = shallowRef<DatasetProfile | null>(null)
const error = ref('')
const busy = ref(false)
const dragging = ref(false)
const options = reactive({ delimiter: '', encoding: 'utf-8', quoteChar: '"', escapeChar: '"', headerRow: 1, sheet: '', range: '' })
let current: Job<ParsedFile> | null = null

const file = computed(() => queue.value[index.value])
const isCsv = computed(() => !!file.value && formatOf(file.value.name) === 'csv')
const preview = computed(() => parsed.value?.table.rows.slice(0, app.settings.previewRows) ?? [])
const duplicate = computed(() => !!file.value && app.sources.some(s =>
  s.workspaceId === props.workspaceId && s.id !== props.replaceId && s.originalName === file.value!.name && s.size === file.value!.size))

function add(list: FileList | null | undefined) {
  const accepted: File[] = []
  rejected.value = []
  for (const f of Array.from(list ?? [])) {
    if (!formatOf(f.name)) rejected.value.push(`${f.name}: unsupported format (use CSV, TSV, XLSX or XLS)`)
    else if (!f.size) rejected.value.push(`${f.name}: the file is empty`)
    else if (f.size > app.settings.maxFileMB * 1048576)
      rejected.value.push(`${f.name}: ${bytes(f.size)} is over your ${app.settings.maxFileMB} MB limit (change it in Settings)`)
    else accepted.push(f)
  }
  queue.value = props.replaceId ? accepted.slice(0, 1) : accepted
  index.value = 0
  if (queue.value.length) start()
}

function start() {
  Object.assign(options, { delimiter: '', encoding: 'utf-8', quoteChar: '"', escapeChar: '"', headerRow: 1, sheet: '', range: '' })
  read()
}

async function read() {
  if (!file.value) return
  current?.cancel()
  busy.value = true
  error.value = ''
  parsed.value = profile.value = null
  const job = engine.parse(file.value.name, await file.value.arrayBuffer(), { ...options })
  current = job
  try {
    const result = await job.promise
    parsed.value = result
    options.sheet = result.sheet ?? ''
    // Quick look at a sample; the full profile is on the source page.
    profile.value = profileTable({ columns: result.table.columns, rows: result.table.rows.slice(0, 500) }, app.settings.dayFirst)
  } catch (e) {
    if (e instanceof Cancelled) return
    error.value = (e as Error).message
  }
  if (current === job) busy.value = false
}

function next() {
  if (index.value + 1 < queue.value.length) { index.value++; start() }
  else emit('close')
}

async function confirm() {
  if (!file.value || !parsed.value) return
  busy.value = true
  try {
    await app.saveSource(props.workspaceId, file.value, parsed.value, { ...options }, props.replaceId)
    toast(`${file.value.name} imported`)
    next()
  } catch (e) {
    error.value = `Could not save: ${(e as Error).message}`
  }
  busy.value = false
}

function close() {
  current?.cancel()
  emit('close')
}
</script>

<template>
  <Modal :title="replaceId ? 'Replace file' : 'Import files'" wide @close="close">
    <label
      v-if="!file" class="flex cursor-pointer flex-col items-center rounded-xl border-2 border-dashed px-6 py-12 text-center focus-within:border-ink"
      :class="dragging ? 'border-ink bg-subtle' : 'border-line'"
      @dragover.prevent="dragging = true" @dragleave="dragging = false" @drop.prevent="dragging = false; add($event.dataTransfer?.files)"
    >
      <Icon name="upload" :size="32" />
      <strong class="mt-3">Drop files here or browse</strong>
      <span class="mt-1 text-muted">CSV, TSV, XLSX or XLS, up to {{ app.settings.maxFileMB }} MB. Files stay in this browser.</span>
      <input type="file" class="sr-only" accept=".csv,.tsv,.xlsx,.xls" :multiple="!replaceId" @change="add(($event.target as HTMLInputElement).files)" />
    </label>
    <p v-for="r in rejected" :key="r" class="mt-2 text-bad">{{ r }}</p>

    <div v-if="file" class="space-y-3">
      <div class="flex flex-wrap items-baseline justify-between gap-2">
        <strong class="min-w-0 break-all">{{ file.name }}</strong>
        <span class="text-muted">{{ bytes(file.size) }} · file {{ index + 1 }} of {{ queue.length }}</span>
      </div>
      <p v-if="duplicate" class="rounded-lg bg-warn-bg px-3 py-2 text-warn">A file with this name and size is already in this workspace.</p>

      <div class="grid grid-cols-2 gap-2 sm:grid-cols-5">
        <template v-if="isCsv">
          <div><span class="label">Delimiter</span>
            <Select v-model="options.delimiter" label="Delimiter" :options="delimiters" @change="read" />
          </div>
          <div><span class="label">Encoding</span>
            <Select v-model="options.encoding" label="Encoding" :options="encodings" @change="read" />
          </div>
          <label><span class="label">Quote</span><input v-model="options.quoteChar" class="input" maxlength="1" @change="read" /></label>
          <label><span class="label">Escape</span><input v-model="options.escapeChar" class="input" maxlength="1" @change="read" /></label>
        </template>
        <template v-else>
          <div v-if="parsed?.sheets" class="col-span-2"><span class="label">Sheet</span>
            <Select v-model="options.sheet" label="Sheet" :options="parsed.sheets.map(s => ({ value: s, label: s }))" @change="read" />
          </div>
          <label><span class="label">Cell range</span><input v-model.trim="options.range" class="input" placeholder="All, or A1:F200" @change="read" /></label>
        </template>
        <label><span class="label">Header row (0 = none)</span><input v-model.number="options.headerRow" type="number" min="0" class="input" @change="read" /></label>
      </div>

      <p v-if="busy" class="py-8 text-center text-muted">Reading file…</p>
      <p v-if="error" class="rounded-lg bg-bad-bg px-3 py-2 text-bad">{{ error }}</p>

      <template v-if="parsed">
        <p class="text-muted">{{ plural(parsed.table.rows.length, 'row') }} · {{ plural(parsed.table.columns.length, 'column') }}. Showing the first {{ count(preview.length) }}.</p>
        <p v-for="w in parsed.warnings" :key="w" class="text-warn">{{ w }}</p>
        <div class="max-h-72 overflow-auto rounded-lg border border-line">
          <table class="w-full whitespace-nowrap text-left">
            <thead class="sticky top-0 bg-subtle text-xs">
              <tr>
                <th v-for="(c, i) in parsed.table.columns" :key="c" class="px-3 py-2 align-top">
                  {{ c }}
                  <div class="font-normal text-muted">{{ profile?.columns[i]?.type }}<span v-if="profile?.columns[i]?.warnings.length" class="text-warn" :title="profile.columns[i]!.warnings.join(', ')"> · check</span></div>
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(row, r) in preview" :key="r" class="border-t border-line">
                <td v-for="(v, c) in row" :key="c" class="max-w-64 truncate px-3 py-1.5">{{ v || '—' }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
    </div>

    <template v-if="file" #footer>
      <button type="button" class="btn" @click="next">{{ queue.length > 1 ? 'Skip file' : 'Cancel' }}</button>
      <button type="button" class="btn btn-primary" :disabled="!parsed || busy" @click="confirm">{{ replaceId ? 'Replace' : 'Import' }}</button>
    </template>
  </Modal>
</template>
