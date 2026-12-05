<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import Empty from '../components/Empty.vue'
import Icon from '../components/Icon.vue'
import Menu from '../components/Menu.vue'
import Status from '../components/Status.vue'
import { useActions } from '../composables/actions'
import { useApp } from '../stores/app'
import { ago, plural } from '../utils'

const app = useApp()
const { newWorkflow, workflowMenu } = useActions()
const list = computed(() => [...app.workflows].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)))
const workspace = (id: string) => app.workspaces.find(w => w.id === id)?.name
</script>

<template>
  <div class="space-y-4">
    <div class="flex items-center justify-between gap-3">
      <h1>Workflows</h1>
      <button type="button" class="btn btn-primary" @click="newWorkflow()">Create workflow<Icon name="add" :size="18" /></button>
    </div>
    <div v-if="list.length" class="card">
      <div v-for="f in list" :key="f.id" class="list-row">
        <span class="rounded-lg bg-subtle p-2"><Icon name="flow" /></span>
        <RouterLink :to="`/workspaces/${f.workspaceId}/workflows/${f.id}`" class="min-w-0 grow">
          <span class="line-clamp-2 break-words font-medium">{{ f.name }}</span>
          <span class="block truncate text-xs text-muted">{{ workspace(f.workspaceId) }} · {{ plural(f.steps.length, 'step') }} · {{ ago(f.updatedAt) }}</span>
        </RouterLink>
        <Status :status="app.recentRuns.find(r => r.workflowId === f.id)?.status" />
        <Menu :items="workflowMenu(f)" />
      </div>
    </div>
    <Empty v-else icon="flow" title="No workflows yet" text="Create one from a template or start blank." />
  </div>
</template>
