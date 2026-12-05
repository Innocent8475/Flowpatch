<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import ActivityChart from '../components/ActivityChart.vue'
import Empty from '../components/Empty.vue'
import Icon from '../components/Icon.vue'
import RunList from '../components/RunList.vue'
import StatCard from '../components/StatCard.vue'
import WorkspaceCard from '../components/WorkspaceCard.vue'
import { useActions } from '../composables/actions'
import { useApp } from '../stores/app'

const app = useApp()
const { newWorkspace, newWorkflow, loadSample } = useActions()

const issues = (s: (typeof app.runs)[number]['stats']) =>
  (s.unmatched ?? 0) + (s.changed ?? 0) + (s.duplicates ?? 0) + (s.invalid ?? 0)

/** 14 daily totals ending today. */
function daily<T>(items: T[], date: (t: T) => string, value: (t: T) => number = () => 1): number[] {
  const today = new Date()
  today.setHours(23, 59, 59, 999)
  const out = new Array<number>(14).fill(0)
  for (const item of items) {
    const age = Math.floor((today.getTime() - Date.parse(date(item))) / 86_400_000)
    if (age >= 0 && age < 14) out[13 - age]! += value(item)
  }
  return out
}

const stats = computed(() => [
  { icon: 'file' as const, label: 'Files processed', value: app.sources.length, daily: daily(app.sources, s => s.createdAt) },
  { icon: 'flow' as const, label: 'Workflows run', value: app.runs.length, daily: daily(app.runs, r => r.startedAt) },
  { icon: 'check' as const, label: 'Records matched', value: app.runs.reduce((a, r) => a + (r.stats.matched ?? 0), 0), daily: daily(app.runs, r => r.startedAt, r => r.stats.matched ?? 0) },
  { icon: 'warning' as const, label: 'Issues found', value: app.runs.reduce((a, r) => a + issues(r.stats), 0), daily: daily(app.runs, r => r.startedAt, r => issues(r.stats)) },
])
const recent = computed(() => app.workspaces.filter(w => !w.archived).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 3))
</script>

<template>
  <div class="space-y-6">
    <div class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 class="!text-3xl sm:!text-4xl">{{ app.workspaces.length ? 'Welcome back' : 'Welcome to Flowpatch' }}{{ app.settings.name ? `, ${app.settings.name.split(' ')[0]}` : '' }}</h1>
        <p class="mt-1 text-base text-muted">Connect files. Define rules. Find differences. Produce clean data.</p>
      </div>
      <div class="flex flex-wrap gap-2">
        <button type="button" class="btn" @click="newWorkspace()">New workspace</button>
        <button type="button" class="btn btn-primary" @click="newWorkflow()">Create workflow<Icon name="add" :size="18" /></button>
      </div>
    </div>

    <Empty v-if="!app.workspaces.length" icon="flow" title="Start with two files" text="Import an original and an updated spreadsheet, match them on a column, review the differences and export the result. Everything runs in this browser.">
      <button type="button" class="btn btn-primary" @click="loadSample">Try the sample</button>
      <button type="button" class="btn" @click="newWorkspace()">Import my own files</button>
    </Empty>

    <template v-else>
      <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard v-for="s in stats" :key="s.label" v-bind="s" />
      </div>

      <div class="grid gap-3 lg:grid-cols-5">
        <ActivityChart class="min-w-0 lg:col-span-3" />
        <section class="card min-w-0 lg:col-span-2">
          <div class="flex items-center justify-between px-4 py-4">
            <h2>Recent workflows</h2>
            <RouterLink to="/runs" class="flex items-center gap-1 font-medium">View all<Icon name="right" :size="16" /></RouterLink>
          </div>
          <RunList v-if="app.runs.length" :runs="app.recentRuns.slice(0, 4)" />
          <p v-else class="px-4 pb-6 text-muted">Run a workflow to see it here.</p>
        </section>
      </div>

      <section>
        <div class="mb-3 flex items-center justify-between">
          <h2>Recent workspaces</h2>
          <RouterLink to="/workspaces" class="flex items-center gap-1 font-medium">All workspaces<Icon name="right" :size="16" /></RouterLink>
        </div>
        <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <WorkspaceCard v-for="w in recent" :key="w.id" :workspace="w" />
        </div>
      </section>
    </template>
  </div>
</template>
