<script setup lang="ts">
import { computed } from 'vue'
import type { KeyPair } from '../engine/ops/compare'
import type { Field } from '../engine/ops/shared'
import { getOperation } from '../engine/registry'
import type { DataSource, EngineStep } from '../types'
import Icon from './Icon.vue'
import Select from './Select.vue'

/** The form is generated from the operation's field list, so every operation looks alike. */
const props = defineProps<{
  step: EngineStep
  sources: DataSource[]
  first: boolean
  /** Column names for each input field. */
  columns: Record<string, string[]>
}>()

const op = computed(() => getOperation(props.step.operation))
const fields = computed(() => op.value.fields.filter(f => !f.when || f.when.in.includes(props.step.config[f.when.key])))
const columnsFor = (f: Field) => props.columns[f.of ?? 'input'] ?? []
const list = (key: string) => (props.step.config[key] as string[] | undefined) ?? []
const pairs = (key: string) => props.step.config[key] as KeyPair[]
const names = (list: string[] = []) => list.map(c => ({ value: c, label: c }))
const inputOptions = computed(() => [
  ...(props.first ? [] : [{ value: 'previous', label: 'Output of previous step' }]),
  ...props.sources.map(s => ({ value: s.id, label: s.name })),
])

function toggle(key: string, name: string) {
  const now = list(key)
  props.step.config[key] = now.includes(name) ? now.filter(n => n !== name) : [...now, name]
}
</script>

<template>
  <div class="space-y-4">
    <label class="block"><span class="label">Step name</span><input v-model="step.name" class="input" maxlength="80" /></label>
    <p class="text-muted">{{ op.description }}</p>

    <div v-for="f in fields" :key="f.key">
      <label v-if="f.type === 'boolean'" class="flex items-center gap-2 font-medium">
        <input v-model="step.config[f.key]" type="checkbox" />{{ f.label }}
      </label>

      <fieldset v-else-if="f.type === 'columns'">
        <legend class="label">{{ f.label }}<span v-if="f.required"> *</span></legend>
        <div class="max-h-44 overflow-auto rounded-lg border border-line p-1">
          <label v-for="c in columnsFor(f)" :key="c" class="flex items-center gap-2 rounded-md px-2 py-1 hover:bg-subtle">
            <input type="checkbox" :checked="list(f.key).includes(c)" @change="toggle(f.key, c)" /><span class="truncate">{{ c }}</span>
          </label>
          <p v-if="!columnsFor(f).length" class="px-2 py-1 text-muted">Choose a dataset first.</p>
        </div>
        <button v-for="missing in list(f.key).filter(n => columnsFor(f).length && !columnsFor(f).includes(n))" :key="missing" type="button" class="mt-1 mr-1 rounded-md bg-bad-bg px-2 py-1 text-xs text-bad" @click="toggle(f.key, missing)">“{{ missing }}” not found. Remove</button>
      </fieldset>

      <fieldset v-else-if="f.type === 'keyPairs'">
        <legend class="label">{{ f.label }} *</legend>
        <div v-for="(pair, i) in pairs(f.key)" :key="i" class="mb-2 flex items-center gap-1.5">
          <Select v-model="pair.left" class="grow basis-0" label="Left column" placeholder="Left column" :options="names(columns.left)" />
          <span class="text-muted">=</span>
          <Select v-model="pair.right" class="grow basis-0" label="Right column" placeholder="Right column" :options="names(columns.right)" />
          <button v-if="pairs(f.key).length > 1" type="button" class="btn btn-ghost btn-icon" aria-label="Remove pair" @click="pairs(f.key).splice(i, 1)"><Icon name="trash" :size="18" /></button>
        </div>
        <button type="button" class="btn" @click="pairs(f.key).push({ left: '', right: '' })">Add column pair</button>
      </fieldset>

      <div v-else-if="['input', 'column', 'select'].includes(f.type)">
        <span class="label">{{ f.label }}<span v-if="f.required"> *</span></span>
        <Select v-if="f.type === 'input'" v-model="step.config[f.key]" :label="f.label" placeholder="Select a dataset" :options="inputOptions" />
        <Select v-else-if="f.type === 'column'" v-model="step.config[f.key]" :label="f.label" placeholder="Select a column" :options="names(columnsFor(f))" />
        <Select v-else v-model="step.config[f.key]" :label="f.label" :options="f.options ?? []" />
      </div>
      <label v-else class="block">
        <span class="label">{{ f.label }}<span v-if="f.required"> *</span></span>
        <input v-if="f.type === 'number'" v-model.number="step.config[f.key]" type="number" step="any" class="input" />
        <input v-else v-model="step.config[f.key]" class="input" />
      </label>
      <p v-if="f.help" class="mt-1 text-xs text-muted">{{ f.help }}</p>
    </div>
  </div>
</template>
