import { defineStore } from 'pinia'
import { computed, reactive, ref, watch } from 'vue'
import { formatOf, type ParsedFile } from '../engine/parse'
import { Cancelled, engine, type Job } from '../services/engine'
import { storage, type StoreName } from '../services/storage'
import { preferences } from '../composables/ui'
import { sampleCustomers, sampleUpdated } from '../sample'
import { makeStep } from '../templates'
import type {
  Activity, DataSource, EngineStep, ExportRecord, RunResult, Settings, Table, Workflow, WorkflowRun, Workspace,
} from '../types'
import { now, plain, uid } from '../utils'

const SETTINGS_KEY = 'flowpatch:settings'

const systemDark = matchMedia('(prefers-color-scheme: dark)')

const defaultSettings = (): Settings => ({
  name: '', maxFileMB: 25, dayFirst: true,
  themeMode: 'system', theme: systemDark.matches ? 'dark' : 'light',
  density: 'comfortable', reduceMotion: false, weekStart: 1, previewRows: 50,
  exportFormat: 'xlsx', csvDelimiter: ',', csvBom: true, guardFormulas: true, exportNotes: true,
  openResults: true, confirmDelete: true,
})

function loadSettings(): Settings {
  const defaults = defaultSettings()
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') as Partial<Settings>
    // Settings saved before "system" existed keep the theme that was chosen.
    if (saved.theme && !saved.themeMode) saved.themeMode = saved.theme
    return { ...defaults, ...saved }
  } catch {
    return defaults
  }
}

export const useApp = defineStore('app', () => {
  const ready = ref(false)
  const loadError = ref('')
  const workspaces = ref<Workspace[]>([])
  const sources = ref<DataSource[]>([])
  const workflows = ref<Workflow[]>([])
  const runs = ref<WorkflowRun[]>([])
  const exports = ref<ExportRecord[]>([])
  const activity = ref<Activity[]>([])
  const settings = reactive<Settings>(loadSettings())

  const applyThemeMode = () => {
    settings.theme = settings.themeMode === 'system' ? (systemDark.matches ? 'dark' : 'light') : settings.themeMode
  }
  systemDark.addEventListener('change', applyThemeMode)
  watch(() => settings.themeMode, applyThemeMode, { immediate: true })

  watch(settings, s => {
    preferences.confirmDelete = s.confirmDelete
    document.documentElement.dataset.theme = s.theme
    document.documentElement.dataset.motion = s.reduceMotion ? 'reduce' : ''
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', s.theme === 'dark' ? '#131315' : '#ffffff')
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)) } catch { /* private mode */ }
  }, { immediate: true, deep: true })

  async function load() {
    try {
      const [w, s, f, r, e, a] = await Promise.all([
        storage.all<Workspace>('workspaces'), storage.all<DataSource>('sources'), storage.all<Workflow>('workflows'),
        storage.all<WorkflowRun>('runs'), storage.all<ExportRecord>('exports'), storage.all<Activity>('activity'),
      ])
      workspaces.value = w; sources.value = s; workflows.value = f; runs.value = r; exports.value = e; activity.value = a
    } catch (e) {
      loadError.value = `Browser storage is unavailable: ${(e as Error).message}`
    }
    ready.value = true
  }

  const recentRuns = computed(() => [...runs.value].sort((a, b) => b.startedAt.localeCompare(a.startedAt)))
  const recentActivity = computed(() => [...activity.value].sort((a, b) => b.at.localeCompare(a.at)))

  /** Saves a record and keeps the in-memory list in step. */
  async function save<T extends { id: string }>(store: StoreName, list: { value: T[] }, record: T): Promise<T> {
    const value = plain(record)
    await storage.put(store, value)
    const i = list.value.findIndex(x => x.id === value.id)
    if (i < 0) list.value.push(value)
    else list.value[i] = value
    return value
  }

  async function log(workspaceId: string, text: string) {
    await save('activity', activity, { id: uid(), workspaceId, text, at: now() })
  }

  async function touch(workspaceId: string) {
    const w = workspaces.value.find(x => x.id === workspaceId)
    if (w) await save('workspaces', workspaces, { ...w, updatedAt: now() })
  }

  // Workspaces

  async function createWorkspace(name: string, description = '') {
    const w = await save('workspaces', workspaces, { id: uid(), name, description, archived: false, createdAt: now(), updatedAt: now() })
    await log(w.id, `Created workspace “${name}”`)
    return w
  }

  const updateWorkspace = (w: Workspace) => save('workspaces', workspaces, { ...w, updatedAt: now() })

  async function deleteWorkspace(id: string) {
    for (const s of sources.value.filter(x => x.workspaceId === id)) await dropSource(s.id)
    for (const f of workflows.value.filter(x => x.workspaceId === id)) await storage.remove('workflows', f.id)
    for (const r of runs.value.filter(x => x.workspaceId === id)) await dropRun(r.id)
    for (const e of exports.value.filter(x => x.workspaceId === id)) await dropExport(e.id)
    for (const a of activity.value.filter(x => x.workspaceId === id)) await storage.remove('activity', a.id)
    await storage.remove('workspaces', id)
    await load()
  }

  /** Copies files and workflows. Runs and exports stay with the original. */
  async function duplicateWorkspace(id: string) {
    const original = workspaces.value.find(w => w.id === id)!
    const copy = await createWorkspace(`${original.name} (copy)`, original.description)
    const ids = new Map<string, string>()
    for (const s of sources.value.filter(x => x.workspaceId === id))
      ids.set(s.id, (await duplicateSource(s.id, copy.id, s.name)).id)
    for (const f of workflows.value.filter(x => x.workspaceId === id)) {
      const steps = plain(f.steps)
      for (const step of steps)
        for (const [k, v] of Object.entries(step.config))
          if (typeof v === 'string' && ids.has(v)) step.config[k] = ids.get(v)
      await save('workflows', workflows, { ...f, id: uid(), workspaceId: copy.id, steps })
    }
    return copy
  }

  // Sources

  async function saveSource(
    workspaceId: string, file: File, parsed: ParsedFile, options: DataSource['options'], replaceId?: string,
  ) {
    const old = sources.value.find(s => s.id === replaceId)
    const id = old?.id ?? uid()
    // Tables go to storage as raw objects: they are large and never made reactive.
    await storage.put('tables', { id, table: parsed.table } as { id: string })
    await storage.put('files', { id, blob: new Blob([await file.arrayBuffer()], { type: file.type }) } as { id: string })
    const source = await save('sources', sources, {
      id, workspaceId,
      name: old?.name ?? file.name,
      originalName: file.name,
      format: formatOf(file.name) ?? 'csv',
      size: file.size,
      rowCount: parsed.table.rows.length,
      columns: parsed.table.columns,
      sheets: parsed.sheets,
      options: { ...options, sheet: parsed.sheet },
      typeOverrides: old?.typeOverrides ?? {},
      createdAt: old?.createdAt ?? now(),
      updatedAt: now(),
    } as DataSource)
    await log(workspaceId, `${old ? 'Replaced data in' : 'Imported'} ${source.name}`)
    await touch(workspaceId)
    return source
  }

  const updateSource = (s: DataSource) => save('sources', sources, s)

  async function getTable(sourceId: string): Promise<Table> {
    const record = await storage.get<{ table: Table }>('tables', sourceId)
    if (!record) throw new Error('The data for this source is missing. Import it again.')
    return record.table
  }

  async function getFile(sourceId: string): Promise<Blob | undefined> {
    return (await storage.get<{ blob: Blob }>('files', sourceId))?.blob
  }

  async function duplicateSource(id: string, workspaceId?: string, name?: string) {
    const s = sources.value.find(x => x.id === id)!
    const copyId = uid()
    await storage.put('tables', { id: copyId, table: await getTable(id) } as { id: string })
    const blob = await getFile(id)
    if (blob) await storage.put('files', { id: copyId, blob } as { id: string })
    return save('sources', sources, {
      ...s, id: copyId, workspaceId: workspaceId ?? s.workspaceId, name: name ?? `Copy of ${s.name}`, createdAt: now(), updatedAt: now(),
    })
  }

  async function dropSource(id: string) {
    for (const store of ['sources', 'tables', 'files'] as const) await storage.remove(store, id)
    sources.value = sources.value.filter(s => s.id !== id)
  }

  async function removeSource(id: string) {
    const s = sources.value.find(x => x.id === id)
    await dropSource(id)
    if (s) await log(s.workspaceId, `Removed ${s.name}`)
  }

  // Workflows

  async function createWorkflow(workspaceId: string, name: string, steps: EngineStep[] = [], description = '') {
    const f = await save('workflows', workflows, { id: uid(), workspaceId, name, description, steps, createdAt: now(), updatedAt: now() })
    await log(workspaceId, `Created workflow “${name}”`)
    await touch(workspaceId)
    return f
  }

  const updateWorkflow = (f: Workflow) => save('workflows', workflows, { ...f, updatedAt: now() })

  async function duplicateWorkflow(id: string) {
    const f = workflows.value.find(x => x.id === id)!
    return createWorkflow(f.workspaceId, `${f.name} (copy)`, plain(f.steps), f.description)
  }

  async function removeWorkflow(id: string) {
    await storage.remove('workflows', id)
    workflows.value = workflows.value.filter(f => f.id !== id)
  }

  // Runs

  const active = ref<{ workflowId: string; progress: number; label: string; cancel: () => void } | null>(null)

  async function runWorkflow(workflowId: string): Promise<WorkflowRun> {
    if (active.value) throw new Error('Another workflow is still running.')
    const flow = plain(workflows.value.find(f => f.id === workflowId)!)
    const state = reactive({ workflowId, progress: 0, label: 'Loading data', cancel: () => {} })
    let cancelled = false
    state.cancel = () => { cancelled = true }
    active.value = state

    const run: WorkflowRun = {
      id: uid(), workspaceId: flow.workspaceId, workflowId, workflowName: flow.name,
      number: Math.max(0, ...runs.value.filter(r => r.workspaceId === flow.workspaceId).map(r => r.number)) + 1,
      status: 'completed', startedAt: now(), completedAt: '', inputs: [],
      inputRows: 0, outputRows: 0, stats: {}, warnings: [],
    }
    try {
      const referenced = new Set(flow.steps.filter(s => s.enabled).flatMap(s => Object.values(s.config).filter(v => typeof v === 'string')))
      const inputs = []
      for (const s of sources.value.filter(x => x.workspaceId === flow.workspaceId && referenced.has(x.id))) {
        inputs.push({ id: s.id, name: s.name, table: await getTable(s.id) })
        run.inputs.push({ id: s.id, name: s.name, rows: s.rowCount })
      }
      if (cancelled) throw new Cancelled()
      const job: Job<RunResult['output']> = engine.run(flow.steps, inputs, { dayFirst: settings.dayFirst }, (progress, label) => {
        state.progress = progress
        state.label = label
      })
      state.cancel = job.cancel
      const output = await job.promise
      run.inputRows = output.inputRows
      run.outputRows = output.output.rows.length
      run.warnings = output.warnings
      run.status = output.warnings.length ? 'warnings' : 'completed'
      for (const step of output.steps)
        for (const [k, v] of Object.entries(step.stats) as [keyof WorkflowRun['stats'], number][])
          run.stats[k] = (run.stats[k] ?? 0) + v
      await storage.put('results', { id: run.id, output, decisions: {} } as RunResult)
    } catch (e) {
      run.status = e instanceof Cancelled ? 'cancelled' : 'failed'
      run.error = (e as Error).message
    } finally {
      active.value = null
    }
    run.completedAt = now()
    await save('runs', runs, run)
    await log(run.workspaceId, `${run.status === 'failed' ? 'Failed' : run.status === 'cancelled' ? 'Cancelled' : 'Completed'} “${flow.name}” (run ${run.number})`)
    await touch(run.workspaceId)
    return run
  }

  const getResult = (runId: string) => storage.get<RunResult>('results', runId)
  const saveResult = (result: RunResult) => storage.put('results', result)

  async function dropRun(id: string) {
    await storage.remove('runs', id)
    await storage.remove('results', id)
    runs.value = runs.value.filter(r => r.id !== id)
  }

  // Exports

  async function addExport(record: Omit<ExportRecord, 'id' | 'createdAt'>, blob: Blob) {
    const e: ExportRecord = { ...record, id: uid(), createdAt: now() }
    await storage.put('blobs', { id: e.id, blob } as { id: string })
    await save('exports', exports, e)
    await log(e.workspaceId, `Exported ${e.name}`)
  }

  const getExportBlob = async (id: string) => (await storage.get<{ blob: Blob }>('blobs', id))?.blob

  async function dropExport(id: string) {
    await storage.remove('exports', id)
    await storage.remove('blobs', id)
    exports.value = exports.value.filter(e => e.id !== id)
  }

  const resetSettings = () => Object.assign(settings, defaultSettings(), { name: settings.name })

  async function clearAll() {
    await storage.clear()
    await load()
  }

  /** A ready-to-run workspace built from the bundled demo files. */
  async function loadSample() {
    const w = await createWorkspace('Customer reconciliation', 'Sample data: compare an old and an updated customer list.')
    const ids: string[] = []
    for (const [name, text] of [['customers.csv', sampleCustomers], ['updated_customers.csv', sampleUpdated]] as const) {
      const file = new File([text], name, { type: 'text/csv' })
      const parsed = await engine.parse(name, await file.arrayBuffer(), { headerRow: 1 }).promise
      ids.push((await saveSource(w.id, file, parsed, { headerRow: 1, delimiter: ',' })).id)
    }
    const compare = await createWorkflow(w.id, 'Compare customer lists', [
      makeStep('compare', 0, undefined, { left: ids[0], right: ids[1], keys: [{ left: 'customer_id', right: 'customer_id' }] }),
    ])
    await createWorkflow(w.id, 'Find duplicate customers', [
      makeStep('trim', 0, undefined, { input: ids[0] }),
      makeStep('dedupe', 1, undefined, { columns: ['email'], behavior: 'remove' }),
    ])
    return { workspace: w, workflow: compare }
  }

  return {
    ready, loadError, load, workspaces, sources, workflows, runs, exports, activity, settings, active,
    recentRuns, recentActivity,
    createWorkspace, updateWorkspace, deleteWorkspace, duplicateWorkspace,
    saveSource, updateSource, getTable, getFile, duplicateSource, removeSource,
    createWorkflow, updateWorkflow, duplicateWorkflow, removeWorkflow,
    runWorkflow, getResult, saveResult, dropRun,
    addExport, getExportBlob, dropExport, clearAll, loadSample, resetSettings,
  }
})
