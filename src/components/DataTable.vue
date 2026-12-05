<script setup lang="ts">
import { useVirtualizer } from '@tanstack/vue-virtual'
import { computed, reactive, ref, useId, useTemplateRef, watch } from 'vue'
import { parseDate, parseNumber } from '../engine/values'
import type { ColumnType } from '../engine/profile'
import type { Decision } from '../engine/types'
import { usePointerSort } from '../composables/sort'
import { useApp } from '../stores/app'
import type { Table } from '../types'
import { count } from '../utils'
import Icon from './Icon.vue'
import Select from './Select.vue'

/** The one table used for previews, comparison, results and review. Cells render as text only. */
const props = defineProps<{
  table: Table
  types?: Record<string, ColumnType>
  marks?: number[][]
  before?: string[][]
  notes?: string[]
  decisions?: Record<number, Decision>
  selectable?: boolean
  clickable?: boolean
}>()
const emit = defineEmits<{ open: [row: number] }>()
const selected = defineModel<Set<number>>('selected', { default: () => new Set<number>() })

const app = useApp()
const ROW = app.settings.density === 'compact' ? 28 : 36
const query = ref('')
const filterCol = ref(-1)
const sort = ref<{ col: number; dir: 1 | -1 } | null>(null)
const hidden = ref(new Set<number>())
const widths = reactive<Record<number, number>>({})
const columnsId = useId()
const order = ref<number[]>([])
watch(() => props.table.columns.join('\u0001'), () => { order.value = props.table.columns.map((_, i) => i) }, { immediate: true })

function moveColumn(from: number, to: number) {
  if (to < 0 || to >= order.value.length) return
  const next = [...order.value]
  next.splice(to, 0, ...next.splice(from, 1))
  order.value = next
}
const { start: dragColumn } = usePointerSort('data-col-pos', moveColumn)

watch(() => props.table.columns.join('\u0001'), () => {
  sort.value = null; filterCol.value = -1; query.value = ''
  hidden.value = new Set()
  for (const k of Object.keys(widths)) delete widths[+k]
})

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
const sortKey = (v: string): number | string => parseNumber(v) ?? (parseDate(v) ? Date.parse(parseDate(v)!.iso) : v)

/** Row indexes after search and sort. The data itself is never copied or reordered. */
const view = computed(() => {
  const rows = props.table.rows
  const q = query.value.trim().toLowerCase()
  const out: number[] = []
  for (let i = 0; i < rows.length; i++) {
    if (!q) { out.push(i); continue }
    const row = rows[i]!
    const hit = filterCol.value >= 0
      ? row[filterCol.value]?.toLowerCase().includes(q)
      : row.some(v => v.toLowerCase().includes(q)) || props.notes?.[i]?.toLowerCase().includes(q)
    if (hit) out.push(i)
  }
  const s = sort.value
  if (s) {
    const keys = new Map(out.map(i => [i, sortKey(rows[i]![s.col] ?? '')]))
    out.sort((a, b) => {
      const x = keys.get(a)!, y = keys.get(b)!
      // Blank cells stay at the bottom in both directions.
      if (x === '' || y === '') return x === y ? 0 : x === '' ? 1 : -1
      return s.dir * (typeof x === 'number' && typeof y === 'number' ? x - y : collator.compare(String(x), String(y)))
    })
  }
  return out
})

const visible = computed(() => order.value.filter(i => i < props.table.columns.length && !hidden.value.has(i)))

function widthOf(col: number): number {
  if (widths[col]) return widths[col]!
  let chars = props.table.columns[col]!.length + 4
  for (let r = 0; r < Math.min(40, props.table.rows.length); r++) chars = Math.max(chars, props.table.rows[r]![col]?.length ?? 0)
  return Math.min(280, Math.max(96, chars * 9 + 28))
}

const lead = computed(() => 52 + (props.selectable ? 36 : 0))
const hasDecisions = computed(() => !!props.decisions)
const template = computed(() => [
  `${lead.value}px`,
  ...visible.value.map(c => `${widthOf(c)}px`),
  ...(hasDecisions.value ? ['110px'] : []),
  ...(props.notes ? ['320px'] : []),
].join(' '))

const scroller = useTemplateRef<HTMLDivElement>('scroller')
const virtual = useVirtualizer(computed(() => ({
  count: view.value.length,
  getScrollElement: () => scroller.value,
  estimateSize: () => ROW,
  overscan: 12,
})))
watch([query, sort, () => props.table], () => scroller.value?.scrollTo({ top: 0 }))

function toggleSort(col: number) {
  const s = sort.value
  sort.value = s?.col !== col ? { col, dir: 1 } : s.dir === 1 ? { col, dir: -1 } : null
}

function resize(event: PointerEvent, col: number) {
  const start = event.clientX, from = widthOf(col)
  const move = (e: PointerEvent) => { widths[col] = Math.max(64, from + e.clientX - start) }
  const stop = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', stop) }
  addEventListener('pointermove', move)
  addEventListener('pointerup', stop)
}

function toggleColumn(col: number) {
  const next = new Set(hidden.value)
  if (!next.delete(col)) next.add(col)
  hidden.value = next
}

const allSelected = computed(() => view.value.length > 0 && view.value.every(i => selected.value.has(i)))
function toggleAll() {
  const next = new Set(selected.value)
  const on = !allSelected.value
  for (const i of view.value) on ? next.add(i) : next.delete(i)
  selected.value = next
}
function toggle(row: number) {
  const next = new Set(selected.value)
  if (!next.delete(row)) next.add(row)
  selected.value = next
}

const decisionText: Record<Decision, string> = {
  accept: 'Accepted', reject: 'Rejected', exclude: 'Excluded', keep: 'Keep', remove: 'Remove', resolved: 'Resolved',
}
</script>

<template>
  <div class="card flex min-w-0 flex-col overflow-hidden">
    <div class="flex flex-wrap items-center gap-2 border-b border-line p-2">
      <input v-model="query" type="search" class="input !w-auto grow sm:max-w-64" placeholder="Search rows" aria-label="Search rows" />
      <Select v-model="filterCol" class="w-40" label="Search in column" :options="[{ value: -1, label: 'All columns' }, ...table.columns.map((c, i) => ({ value: i, label: c }))]" />
      <button type="button" class="btn" :popovertarget="columnsId">Columns<Icon name="chevron" :size="16" /></button>
      <div :id="columnsId" popover class="m-auto max-h-[70dvh] w-72 overflow-auto rounded-lg border border-line bg-surface p-2 text-ink">
        <div v-for="(i, pos) in order" :key="i" class="flex items-center gap-1 rounded-md px-2 py-0.5 hover:bg-subtle">
          <label class="flex min-w-0 grow items-center gap-2 py-1"><input type="checkbox" :checked="!hidden.has(i)" @change="toggleColumn(i)" /><span class="truncate">{{ table.columns[i] }}</span></label>
          <button type="button" class="p-1 disabled:opacity-30" :disabled="pos === 0" :aria-label="`Move ${table.columns[i]} earlier`" @click="moveColumn(pos, pos - 1)"><Icon name="up" :size="14" /></button>
          <button type="button" class="p-1 disabled:opacity-30" :disabled="pos === order.length - 1" :aria-label="`Move ${table.columns[i]} later`" @click="moveColumn(pos, pos + 1)"><Icon name="down" :size="14" /></button>
        </div>
      </div>
      <span class="ml-auto text-xs text-muted">{{ count(view.length) }} of {{ count(table.rows.length) }} rows</span>
    </div>

    <div ref="scroller" class="relative h-[min(60dvh,34rem)] overflow-auto" role="table" :aria-rowcount="view.length">
      <div class="sticky top-0 z-10 grid w-max min-w-full border-b border-line bg-subtle text-xs font-semibold" :style="{ gridTemplateColumns: template }" role="row">
        <div class="flex h-9 items-center gap-2 px-3">
          <input v-if="selectable" type="checkbox" :checked="allSelected" aria-label="Select all shown rows" @change="toggleAll" />#
        </div>
        <div v-for="c in visible" :key="c" class="relative flex min-w-0 items-center data-[over]:bg-line" role="columnheader" :data-col-pos="order.indexOf(c)" :aria-sort="sort?.col === c ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'">
          <button type="button" class="flex h-9 w-full min-w-0 cursor-grab items-center gap-1 px-3 text-left" title="Click to sort, drag to move" @pointerdown="dragColumn($event, order.indexOf(c))" @click="toggleSort(c)">
            <span class="truncate">{{ table.columns[c] }}</span>
            <span v-if="types?.[table.columns[c]!]" class="rounded border border-line px-1 text-[10px] font-medium text-muted">{{ types[table.columns[c]!] }}</span>
            <Icon v-if="sort?.col === c" :name="sort.dir === 1 ? 'up' : 'down'" :size="12" />
          </button>
          <span class="absolute right-0 top-0 h-full w-1.5 cursor-col-resize touch-none border-r border-line" aria-hidden="true" @pointerdown.prevent="resize($event, c)" />
        </div>
        <div v-if="hasDecisions" class="flex items-center px-3">Review</div>
        <div v-if="notes" class="flex items-center px-3">Explanation</div>
      </div>

      <div class="relative w-max min-w-full" :style="{ height: `${virtual.getTotalSize()}px` }">
        <div
          v-for="item in virtual.getVirtualItems()" :key="view[item.index]"
          class="absolute left-0 top-0 grid w-max min-w-full border-b border-line hover:bg-subtle"
          :class="[clickable && 'cursor-pointer', decisions?.[view[item.index]!] === 'exclude' && 'opacity-45']"
          :style="{ gridTemplateColumns: template, height: `${ROW}px`, lineHeight: `${ROW - 1}px`, transform: `translateY(${item.start}px)` }"
          role="row" :tabindex="clickable ? 0 : undefined"
          @click="clickable && emit('open', view[item.index]!)"
          @keydown.enter="clickable && emit('open', view[item.index]!)"
        >
          <div class="flex items-center gap-2 px-3 text-xs tabular-nums text-muted">
            <input v-if="selectable" type="checkbox" :checked="selected.has(view[item.index]!)" :aria-label="`Select row ${view[item.index]! + 1}`" @click.stop @change="toggle(view[item.index]!)" />
            {{ view[item.index]! + 1 }}
          </div>
          <div
            v-for="c in visible" :key="c" role="cell"
            class="truncate whitespace-pre px-3"
            :class="marks?.[view[item.index]!]?.includes(c) && 'bg-warn-bg font-medium text-warn'"
            :title="before && marks?.[view[item.index]!]?.includes(c) ? `Was: ${before[view[item.index]!]?.[c] || '(empty)'}` : table.rows[view[item.index]!]![c]"
          >
            <span v-if="table.rows[view[item.index]!]![c] === ''" class="text-muted opacity-50">—</span>
            <template v-else>{{ table.rows[view[item.index]!]![c] }}</template>
          </div>
          <div v-if="hasDecisions" class="truncate px-3 text-xs font-semibold">{{ decisions![view[item.index]!] ? decisionText[decisions![view[item.index]!]!] : '' }}</div>
          <div v-if="notes" class="truncate px-3 text-muted" :title="notes[view[item.index]!]">{{ notes[view[item.index]!] }}</div>
        </div>
      </div>
      <p v-if="!view.length" class="p-8 text-center text-muted">No rows to show.</p>
    </div>
  </div>
</template>
