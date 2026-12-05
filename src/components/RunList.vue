<script setup lang="ts">
import { RouterLink } from 'vue-router'
import type { WorkflowRun } from '../types'
import { ago, plural } from '../utils'
import Icon from './Icon.vue'
import Status from './Status.vue'

defineProps<{ runs: WorkflowRun[] }>()
</script>

<template>
  <div>
    <RouterLink v-for="r in runs" :key="r.id" :to="`/workspaces/${r.workspaceId}/runs/${r.id}`" class="list-row hover:bg-subtle">
      <span class="rounded-lg bg-subtle p-2"><Icon name="flow" /></span>
      <span class="min-w-0 grow">
        <span class="block truncate font-medium">{{ r.workflowName }}</span>
        <span class="block truncate text-xs text-muted">Run {{ r.number }} · {{ ago(r.startedAt) }} · {{ plural(r.inputRows, 'record') }}</span>
      </span>
      <Status :status="r.status" />
    </RouterLink>
  </div>
</template>
