<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useApp } from '../stores/app'
import Icon from './Icon.vue'
import Modal from './Modal.vue'

const emit = defineEmits<{ close: [] }>()
const app = useApp()
const router = useRouter()
const query = ref('')
const index = ref(0)

const results = computed(() => {
  const q = query.value.trim().toLowerCase()
  const name = (id: string) => app.workspaces.find(w => w.id === id)?.name ?? ''
  const all = [
    ...app.workspaces.map(w => ({ icon: 'folder' as const, label: w.name, hint: 'Workspace', to: `/workspaces/${w.id}` })),
    ...app.sources.map(s => ({ icon: 'file' as const, label: s.name, hint: name(s.workspaceId), to: `/workspaces/${s.workspaceId}/sources/${s.id}` })),
    ...app.workflows.map(f => ({ icon: 'flow' as const, label: f.name, hint: name(f.workspaceId), to: `/workspaces/${f.workspaceId}/workflows/${f.id}` })),
  ]
  return all.filter(r => `${r.label} ${r.hint}`.toLowerCase().includes(q)).slice(0, 20)
})

function go(i: number) {
  const r = results.value[i]
  if (!r) return
  emit('close')
  router.push(r.to)
}
function move(step: number) {
  index.value = (index.value + step + results.value.length) % Math.max(1, results.value.length)
}
</script>

<template>
  <Modal title="Search" @close="emit('close')">
    <input v-model="query" class="input" autofocus placeholder="Workspaces, files, workflows" aria-label="Search" @input="index = 0" @keydown.down.prevent="move(1)" @keydown.up.prevent="move(-1)" @keydown.enter.prevent="go(index)" />
    <ul class="mt-2">
      <li v-for="(r, i) in results" :key="r.to">
        <button type="button" class="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-subtle" :class="i === index && 'bg-subtle'" @click="go(i)">
          <Icon :name="r.icon" /><span class="min-w-0 grow truncate">{{ r.label }}</span><span class="truncate text-xs text-muted">{{ r.hint }}</span>
        </button>
      </li>
      <li v-if="!results.length" class="px-3 py-6 text-center text-muted">Nothing found.</li>
    </ul>
  </Modal>
</template>
