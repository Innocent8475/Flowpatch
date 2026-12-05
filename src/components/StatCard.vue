<script setup lang="ts">
import { computed } from 'vue'
import { count } from '../utils'
import Icon from './Icon.vue'

const props = defineProps<{
  icon: InstanceType<typeof Icon>['$props']['name']
  label: string
  value: number
  /** 14 daily values, oldest first. */
  daily: number[]
}>()

const change = computed(() => {
  const sum = (a: number[]) => a.reduce((x, y) => x + y, 0)
  const before = sum(props.daily.slice(0, 7))
  // No previous week means there is nothing honest to compare against.
  return before ? Math.round(((sum(props.daily.slice(7)) - before) / before) * 100) : null
})

const points = computed(() => {
  const week = props.daily.slice(7)
  const max = Math.max(1, ...week)
  return week.map((v, i) => `${(i / 6) * 100},${26 - (v / max) * 22}`).join(' ')
})
</script>

<template>
  <div class="card p-4 sm:p-5">
    <Icon :name="icon" :size="24" />
    <div class="mt-3 flex items-end justify-between gap-2">
      <strong class="text-2xl font-bold tabular-nums">{{ count(value) }}</strong>
      <span v-if="change !== null" class="flex items-center gap-0.5 text-xs font-semibold" title="Last 7 days compared with the 7 before">
        <Icon :name="change < 0 ? 'down' : 'up'" :size="14" />{{ Math.abs(change) }}%
      </span>
    </div>
    <div class="text-muted">{{ label }}</div>
    <svg viewBox="0 0 100 28" preserveAspectRatio="none" class="mt-2 h-7 w-full" aria-hidden="true">
      <polyline :points="points" fill="none" stroke="currentColor" stroke-width="1.5" vector-effect="non-scaling-stroke" />
    </svg>
  </div>
</template>
