<script setup lang="ts">
import { useId, useTemplateRef } from 'vue'
import Icon from './Icon.vue'

defineProps<{ items: { label: string; danger?: boolean; run: () => unknown }[]; label?: string }>()
const id = useId()
const trigger = useTemplateRef<HTMLButtonElement>('trigger')
const panel = useTemplateRef<HTMLDivElement>('panel')

// The popover sits in the top layer, so it is never clipped by a card or table.
function place() {
  const r = trigger.value!.getBoundingClientRect()
  const p = panel.value!
  const below = r.bottom + 4
  p.style.left = `${Math.max(8, r.right - p.offsetWidth)}px`
  p.style.top = `${below + p.offsetHeight > innerHeight ? r.top - p.offsetHeight - 4 : below}px`
}
function choose(run: () => unknown) {
  panel.value!.hidePopover()
  run()
}
</script>

<template>
  <button ref="trigger" type="button" class="btn btn-ghost btn-icon" :popovertarget="id" :aria-label="label ?? 'Actions'">
    <Icon name="more" />
  </button>
  <div :id="id" ref="panel" popover class="fixed m-0 min-w-44 rounded-lg border border-line bg-surface p-1 text-ink" @toggle="($event as ToggleEvent).newState === 'open' && place()">
    <button v-for="item in items" :key="item.label" type="button" class="block w-full rounded-md px-3 py-2 text-left hover:bg-subtle" :class="item.danger && 'text-bad'" @click="choose(item.run)">
      {{ item.label }}
    </button>
  </div>
</template>
