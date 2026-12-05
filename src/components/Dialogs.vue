<script setup lang="ts">
import { reactive, watch } from 'vue'
import { ui } from '../composables/ui'
import Modal from './Modal.vue'
import Select from './Select.vue'

const values = reactive<Record<string, string>>({})
watch(() => ui.dialog, d => {
  for (const k of Object.keys(values)) delete values[k]
  for (const f of d?.fields ?? []) values[f.key] = f.value ?? ''
})

function close(result: Record<string, string> | null) {
  const d = ui.dialog
  ui.dialog = null
  d?.resolve(result)
}
function submit() {
  if (ui.dialog?.fields.some(f => f.required && !values[f.key]?.trim())) return
  close(Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v.trim()])))
}
</script>

<template>
  <Modal v-if="ui.dialog" :title="ui.dialog.title" @close="close(null)">
    <form id="dialog-form" class="space-y-3" @submit.prevent="submit">
      <p v-if="ui.dialog.message" class="text-muted">{{ ui.dialog.message }}</p>
      <template v-for="f in ui.dialog.fields" :key="f.key">
        <div v-if="f.options">
          <span class="label">{{ f.label }}</span>
          <Select v-model="values[f.key]" :options="f.options" :label="f.label" />
        </div>
        <label v-else class="block">
          <span class="label">{{ f.label }}</span>
          <input v-model="values[f.key]" class="input" :required="f.required" maxlength="120" />
        </label>
      </template>
    </form>
    <template #footer>
      <button type="button" class="btn" @click="close(null)">Cancel</button>
      <button form="dialog-form" class="btn" :class="ui.dialog.danger ? 'btn-danger' : 'btn-primary'">{{ ui.dialog.confirm }}</button>
    </template>
  </Modal>
  <div class="pointer-events-none fixed inset-x-4 bottom-20 z-50 flex flex-col items-center gap-2 md:bottom-4" role="status">
    <div v-for="t in ui.toasts" :key="t.id" class="max-w-md rounded-lg px-4 py-2.5 font-medium" :class="t.error ? 'bg-bad-bg text-bad' : 'bg-ink text-on-ink'">
      {{ t.text }}
    </div>
  </div>
</template>
