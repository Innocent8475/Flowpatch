<script setup lang="ts">
import type { RunStatus } from '../types'
defineProps<{ status?: RunStatus }>()
const map = {
  completed: ['Completed', 'bg-good-bg text-good'],
  warnings: ['Warnings', 'bg-warn-bg text-warn'],
  failed: ['Failed', 'bg-bad-bg text-bad'],
  cancelled: ['Cancelled', 'bg-subtle text-muted'],
  never: ['Not run', 'bg-subtle text-muted'],
} as const
</script>

<template>
  <span class="inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium" :class="map[status ?? 'never'][1]">
    <span class="size-1.5 rounded-full bg-current" />{{ map[status ?? 'never'][0] }}
  </span>
</template>
