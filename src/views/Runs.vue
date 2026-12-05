<script setup lang="ts">
import Empty from '../components/Empty.vue'
import RunList from '../components/RunList.vue'
import { useApp } from '../stores/app'

const app = useApp()
</script>

<template>
  <div class="space-y-4">
    <h1>Runs</h1>
    <div v-if="app.runs.length" class="card"><RunList :runs="app.recentRuns" /></div>
    <Empty v-else icon="runs" title="No runs yet" text="Every workflow execution is recorded here." />
  </div>
</template>
