<script setup lang="ts">
import { computed, ref } from 'vue'
import Empty from '../components/Empty.vue'
import Icon from '../components/Icon.vue'
import Select from '../components/Select.vue'
import WorkspaceCard from '../components/WorkspaceCard.vue'
import { useActions } from '../composables/actions'
import { useApp } from '../stores/app'

const app = useApp()
const { newWorkspace, loadSample } = useActions()
const query = ref('')
const sort = ref<'date' | 'name'>('date')
const show = ref<'active' | 'recent' | 'archived'>('active')

const list = computed(() => {
  const q = query.value.trim().toLowerCase()
  const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString()
  return app.workspaces
    .filter(w => (show.value === 'archived') === w.archived)
    .filter(w => show.value !== 'recent' || w.updatedAt >= weekAgo)
    .filter(w => `${w.name} ${w.description}`.toLowerCase().includes(q))
    .sort((a, b) => sort.value === 'name' ? a.name.localeCompare(b.name) : b.updatedAt.localeCompare(a.updatedAt))
})
</script>

<template>
  <div class="space-y-4">
    <div class="flex items-center justify-between gap-3">
      <h1>Workspaces</h1>
      <button type="button" class="btn btn-primary" @click="newWorkspace()">New workspace<Icon name="add" :size="18" /></button>
    </div>
    <div class="flex flex-wrap gap-2">
      <input v-model="query" type="search" class="input sm:!w-64" placeholder="Search workspaces" aria-label="Search workspaces" />
      <Select v-model="sort" class="w-40" label="Sort" :options="[{ value: 'date', label: 'Last modified' }, { value: 'name', label: 'Name' }]" />
      <Select v-model="show" class="w-48" label="Filter" :options="[{ value: 'active', label: 'Active' }, { value: 'recent', label: 'Changed this week' }, { value: 'archived', label: 'Archived' }]" />
    </div>
    <div v-if="list.length" class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <WorkspaceCard v-for="w in list" :key="w.id" :workspace="w" />
    </div>
    <Empty v-else icon="folder" title="No workspaces here" :text="app.workspaces.length ? 'Try another search or filter.' : 'A workspace holds the files, workflows and results for one task.'">
      <button v-if="!app.workspaces.length" type="button" class="btn" @click="loadSample">Try the sample</button>
    </Empty>
  </div>
</template>
