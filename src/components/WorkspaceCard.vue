<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { useActions } from '../composables/actions'
import { useApp } from '../stores/app'
import type { Workspace } from '../types'
import { ago, plural } from '../utils'
import Menu from './Menu.vue'
import Status from './Status.vue'

const props = defineProps<{ workspace: Workspace }>()
const app = useApp()
const { workspaceMenu } = useActions()
const files = computed(() => app.sources.filter(s => s.workspaceId === props.workspace.id).length)
const last = computed(() => app.recentRuns.find(r => r.workspaceId === props.workspace.id))
</script>

<template>
  <article class="card flex flex-col p-4">
    <div class="flex items-start gap-2">
      <RouterLink :to="`/workspaces/${workspace.id}`" class="min-w-0 grow">
        <h2 class="truncate">{{ workspace.name }}</h2>
        <p class="mt-0.5 line-clamp-2 min-h-10 text-muted">{{ workspace.description || 'No description' }}</p>
      </RouterLink>
      <Menu :items="workspaceMenu(workspace)" :label="`Actions for ${workspace.name}`" />
    </div>
    <div class="mt-3 flex items-center justify-between gap-2 text-xs text-muted">
      <span>{{ plural(files, 'file') }} · {{ ago(workspace.updatedAt) }}</span>
      <Status :status="last?.status" />
    </div>
    <RouterLink :to="`/workspaces/${workspace.id}`" class="btn mt-3">Open workspace</RouterLink>
  </article>
</template>
