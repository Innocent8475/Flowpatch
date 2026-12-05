<script setup lang="ts">
import { useResizeObserver } from '../composables/resize'
import { computed, ref, useTemplateRef } from 'vue'
import { useApp } from '../stores/app'
import { plural } from '../utils'
import Select from './Select.vue'

const app = useApp()
const week = ref(0)
const box = useTemplateRef<HTMLDivElement>('box')
const width = useResizeObserver(box)
const height = 220, left = 28, bottom = 24, top = 8

const days = computed(() => {
  const monday = new Date()
  monday.setHours(0, 0, 0, 0)
  monday.setDate(monday.getDate() - ((monday.getDay() + 7 - app.settings.weekStart) % 7) - week.value * 7)
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday)
    d.setDate(d.getDate() + i)
    const key = d.toDateString()
    return {
      label: d.toLocaleDateString('en-GB', { weekday: 'short' }),
      runs: app.runs.filter(r => new Date(r.startedAt).toDateString() === key).length,
    }
  })
})
const max = computed(() => Math.max(4, Math.ceil(Math.max(...days.value.map(d => d.runs)) / 4) * 4))
const x = (i: number) => left + 8 + (i / 6) * Math.max(0, width.value - left - 28)
const y = (v: number) => top + (1 - v / max.value) * (height - top - bottom)
const line = computed(() => days.value.map((d, i) => `${i ? 'L' : 'M'}${x(i)} ${y(d.runs)}`).join(' '))
</script>

<template>
  <section class="card p-4 sm:p-5">
    <div class="mb-4 flex items-center justify-between gap-3">
      <h2>Workflow activity</h2>
      <Select v-model="week" class="w-36" label="Period" :options="[{ value: 0, label: 'This week' }, { value: 1, label: 'Last week' }]" />
    </div>
    <div ref="box" class="min-w-0">
      <svg v-if="width" :width="width" :height="height" role="img" :aria-label="'Runs per day: ' + days.map(d => `${d.label} ${d.runs}`).join(', ')">
        <g v-for="n in 5" :key="n">
          <line :x1="left" :x2="width" :y1="y((max / 4) * (n - 1))" :y2="y((max / 4) * (n - 1))" class="stroke-line" />
          <text x="0" :y="y((max / 4) * (n - 1)) + 4" class="fill-muted text-[11px]">{{ (max / 4) * (n - 1) }}</text>
        </g>
        <path :d="`${line} L${x(6)} ${y(0)} L${x(0)} ${y(0)} Z`" class="fill-ink opacity-5" />
        <path :d="line" fill="none" class="stroke-ink" stroke-width="2" />
        <g v-for="(d, i) in days" :key="d.label">
          <circle :cx="x(i)" :cy="y(d.runs)" r="4" class="fill-ink" />
          <circle :cx="x(i)" :cy="y(d.runs)" r="14" class="fill-transparent"><title>{{ d.label }}: {{ plural(d.runs, 'run') }}</title></circle>
          <text :x="x(i)" :y="height - 6" text-anchor="middle" class="fill-muted text-[11px]">{{ d.label }}</text>
        </g>
      </svg>
    </div>
  </section>
</template>
