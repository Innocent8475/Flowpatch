<script setup lang="ts">
import { onMounted, ref } from 'vue'
import Select from '../components/Select.vue'
import { useInstall } from '../composables/pwa'
import { attempt, confirmAction, toast } from '../composables/ui'
import { createBackup, restoreBackup } from '../services/backup'
import { useApp } from '../stores/app'
import { bytes, download, plural } from '../utils'

const app = useApp()
const { installed, ios, canInstall, install } = useInstall()
const version = __APP_VERSION__

const usage = ref('')
const persisted = ref(false)
async function measure() {
  try {
    const estimate = await navigator.storage?.estimate?.()
    if (estimate?.usage !== undefined) usage.value = `${bytes(estimate.usage)} used${estimate.quota ? ` of about ${bytes(estimate.quota)} available` : ''}`
    persisted.value = (await navigator.storage?.persisted?.()) ?? false
  } catch { /* not supported */ }
}
onMounted(measure)

const protect = () => attempt(async () => {
  persisted.value = (await navigator.storage?.persist?.()) ?? false
  toast(persisted.value ? 'Storage is now protected' : 'The browser declined. Installing the app usually helps.', !persisted.value)
})

const backup = () => attempt(async () => {
  download(await createBackup(), `flowpatch-backup-${new Date().toISOString().slice(0, 10)}.json`)
})

async function restore(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  if (!(await confirmAction('Restore backup?', 'Items in the backup replace items with the same ID. Everything else is kept.', 'Restore', true))) return
  await attempt(async () => {
    const restored = await restoreBackup(file)
    await app.load()
    await measure()
    toast(`Restored ${plural(restored, 'workspace')}`)
  })
}

async function clear() {
  if (!(await confirmAction('Delete all data?', 'Every workspace, file, workflow, run and export stored in this browser will be removed. This cannot be undone.', 'Delete everything', true))) return
  await attempt(async () => { await app.clearAll(); await measure(); toast('All data deleted') })
}
function clamp() {
  app.settings.maxFileMB = Math.min(500, Math.max(1, Number(app.settings.maxFileMB) || 25))
}

const choices = {
  theme: [{ value: 'system', label: 'Match system' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }],
  density: [{ value: 'comfortable', label: 'Comfortable' }, { value: 'compact', label: 'Compact' }],
  week: [{ value: 1, label: 'Monday' }, { value: 0, label: 'Sunday' }],
  dates: [{ value: true, label: '3 April (day first)' }, { value: false, label: '4 March (month first)' }],
  preview: [20, 50, 100].map(n => ({ value: n, label: `${n} rows` })),
  format: [{ value: 'xlsx', label: 'XLSX' }, { value: 'csv', label: 'CSV' }],
  delimiter: [{ value: ',', label: 'Comma' }, { value: ';', label: 'Semicolon' }, { value: '\t', label: 'Tab' }, { value: '|', label: 'Pipe' }],
} as const
</script>

<template>
  <div class="max-w-2xl space-y-4">
    <h1>Settings</h1>

    <section class="card space-y-3 p-4">
      <h2>Profile and appearance</h2>
      <label class="block"><span class="label">Your name</span><input v-model="app.settings.name" class="input" maxlength="60" /></label>
      <div class="grid gap-3 sm:grid-cols-3">
        <div><span class="label">Theme</span><Select v-model="app.settings.themeMode" label="Theme" :options="choices.theme" /></div>
        <div><span class="label">Table rows</span><Select v-model="app.settings.density" label="Table rows" :options="choices.density" /></div>
        <div><span class="label">Week starts on</span><Select v-model="app.settings.weekStart" label="Week starts on" :options="choices.week" /></div>
      </div>
      <label class="flex items-center gap-2"><input v-model="app.settings.reduceMotion" type="checkbox" />Reduce motion</label>
    </section>

    <section class="card space-y-3 p-4">
      <h2>Import and processing</h2>
      <div class="grid gap-3 sm:grid-cols-3">
        <div><span class="label">Read 03/04/2026 as</span><Select v-model="app.settings.dayFirst" label="Date order" :options="choices.dates" /></div>
        <div><span class="label">Import preview</span><Select v-model="app.settings.previewRows" label="Import preview" :options="choices.preview" /></div>
        <label><span class="label">File size limit (MB)</span><input v-model.number="app.settings.maxFileMB" type="number" min="1" max="500" class="input" @change="clamp" /></label>
      </div>
      <label class="flex items-center gap-2"><input v-model="app.settings.openResults" type="checkbox" />Open results when a run finishes</label>
      <label class="flex items-center gap-2"><input v-model="app.settings.confirmDelete" type="checkbox" />Ask before deleting a single item</label>
    </section>

    <section class="card space-y-3 p-4">
      <h2>Export defaults</h2>
      <div class="grid gap-3 sm:grid-cols-2">
        <div><span class="label">Format</span><Select v-model="app.settings.exportFormat" label="Export format" :options="choices.format" /></div>
        <div><span class="label">CSV delimiter</span><Select v-model="app.settings.csvDelimiter" label="CSV delimiter" :options="choices.delimiter" /></div>
      </div>
      <label class="flex items-center gap-2"><input v-model="app.settings.exportNotes" type="checkbox" />Include issue explanations</label>
      <label class="flex items-center gap-2"><input v-model="app.settings.csvBom" type="checkbox" />Add a UTF-8 marker so Excel reads CSV accents and ₦ correctly</label>
      <label class="flex items-center gap-2"><input v-model="app.settings.guardFormulas" type="checkbox" />Stop CSV text from running as a spreadsheet formula (recommended)</label>
    </section>

    <section class="card space-y-3 p-4">
      <h2>App</h2>
      <p v-if="installed" class="text-muted">Installed. It opens in its own window and works offline.</p>
      <template v-else>
        <button v-if="canInstall" type="button" class="btn btn-primary" @click="install">Install Flowpatch</button>
        <p v-else class="text-muted">{{ ios ? 'In Safari, tap Share, then “Add to Home Screen”.' : 'Use your browser menu and choose “Install app” or “Add to Home screen”. It needs https or localhost.' }}</p>
      </template>
      <p class="text-xs text-muted">Version {{ version }}</p>
    </section>

    <section class="card space-y-3 p-4">
      <h2>Your data</h2>
      <p class="text-muted">Files are processed and stored only in this browser. Nothing is uploaded.</p>
      <p v-if="usage" class="text-muted">{{ usage }}. {{ persisted ? 'Protected from automatic clean-up.' : 'The browser may clear it when space runs low.' }}</p>
      <div class="flex flex-wrap gap-2">
        <button v-if="!persisted" type="button" class="btn" @click="protect">Protect storage</button>
        <button type="button" class="btn" @click="backup">Download backup</button>
        <label class="btn cursor-pointer focus-within:outline-2">Restore backup<input type="file" accept=".json,application/json" class="sr-only" @change="restore" /></label>
        <button type="button" class="btn" @click="app.resetSettings(); toast('Settings reset')">Reset settings</button>
        <button type="button" class="btn btn-danger" @click="clear">Delete all data</button>
      </div>
    </section>
  </div>
</template>
