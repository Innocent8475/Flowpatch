<script setup lang="ts" generic="T">
import { computed, nextTick, onBeforeUnmount, ref, useId, useTemplateRef } from 'vue'
import Icon from './Icon.vue'

/** Custom dropdown: a listbox in a popover (bottom sheet on phones). */
const props = defineProps<{
  options: readonly { value: T; label: string }[]
  placeholder?: string
  label?: string
}>()
const model = defineModel<T>()
const emit = defineEmits<{ change: [value: T] }>()

const id = useId()
const trigger = useTemplateRef<HTMLButtonElement>('trigger')
const panel = useTemplateRef<HTMLDivElement>('panel')
const list = useTemplateRef<HTMLUListElement>('list')
const search = useTemplateRef<HTMLInputElement>('search')
const open = ref(false)
const query = ref('')
const active = ref(0)

const selected = computed(() => props.options.find(o => Object.is(o.value, model.value)))
const searchable = computed(() => props.options.length > 8)
const shown = computed(() => {
  const q = query.value.trim().toLowerCase()
  return q ? props.options.filter(o => o.label.toLowerCase().includes(q)) : [...props.options]
})

const phone = () => matchMedia('(max-width: 639px)').matches

function place() {
  const p = panel.value!
  p.style.left = p.style.top = p.style.minWidth = ''
  if (phone()) return
  const r = trigger.value!.getBoundingClientRect()
  p.style.minWidth = `${r.width}px`
  p.style.left = `${Math.max(8, Math.min(r.left, innerWidth - p.offsetWidth - 8))}px`
  const below = r.bottom + 4
  p.style.top = `${below + p.offsetHeight > innerHeight - 8 ? Math.max(8, r.top - p.offsetHeight - 4) : below}px`
}

const closeOnScroll = (e: Event) => {
  if (!phone() && !panel.value?.contains(e.target as Node)) panel.value?.hidePopover()
}
const listen = (on: boolean) => (on ? addEventListener : removeEventListener)('scroll', closeOnScroll, true)
onBeforeUnmount(() => listen(false))

async function toggled(e: Event) {
  open.value = (e as ToggleEvent).newState === 'open'
  listen(open.value)
  if (!open.value) { query.value = ''; return }
  active.value = Math.max(0, shown.value.findIndex(o => Object.is(o.value, model.value)))
  await nextTick()
  place()
  // Focusing the search box on touch devices would pop the keyboard over the sheet.
  const target = searchable.value && !matchMedia('(pointer: coarse)').matches ? search.value : list.value
  target?.focus({ preventScroll: true })
  reveal()
}

const reveal = () => nextTick(() => list.value?.children[active.value]?.scrollIntoView({ block: 'nearest' }))

function choose(i: number) {
  const o = shown.value[i]
  if (!o) return
  const changed = !Object.is(o.value, model.value)
  model.value = o.value
  if (changed) emit('change', o.value)
  panel.value!.hidePopover()
  trigger.value!.focus()
}

function keys(e: KeyboardEvent) {
  const last = shown.value.length - 1
  if (e.key === 'ArrowDown') active.value = Math.min(last, active.value + 1)
  else if (e.key === 'ArrowUp') active.value = Math.max(0, active.value - 1)
  else if (e.key === 'Home') active.value = 0
  else if (e.key === 'End') active.value = last
  else if (e.key === 'Enter' || (e.key === ' ' && e.target === list.value)) choose(active.value)
  else if (e.key === 'Escape') { panel.value!.hidePopover(); trigger.value!.focus() }
  else if (e.key === 'Tab') { panel.value!.hidePopover(); return }
  else if (e.key.length === 1 && e.target === list.value) {
    const i = shown.value.findIndex(o => o.label.toLowerCase().startsWith(e.key.toLowerCase()))
    if (i >= 0) active.value = i
  } else return
  // Keep Escape from also closing a surrounding dialog.
  e.preventDefault()
  e.stopPropagation()
  reveal()
}
</script>

<template>
  <div class="min-w-0">
    <button
      ref="trigger" type="button" class="input flex items-center justify-between gap-2 text-left"
      :popovertarget="id" aria-haspopup="listbox" :aria-expanded="open"
      :aria-label="label ? `${label}: ${selected?.label ?? placeholder ?? 'none'}` : undefined"
      @keydown.down.prevent="panel?.showPopover()"
    >
      <span class="truncate" :class="!selected && 'text-muted'">{{ selected?.label ?? placeholder ?? 'Select' }}</span>
      <Icon name="chevron" :size="16" />
    </button>
    <div :id="id" ref="panel" popover class="select-panel" @toggle="toggled" @keydown="keys">
      <p v-if="label" class="px-3 pb-2 pt-1 font-semibold sm:hidden">{{ label }}</p>
      <input v-if="open && searchable" ref="search" v-model="query" class="input mb-1" placeholder="Search options" aria-label="Search options" @input="active = 0" />
      <ul ref="list" role="listbox" tabindex="-1" class="min-h-0 overflow-auto outline-none" :aria-label="label" :aria-activedescendant="`${id}-${active}`">
        <li
          v-for="(o, i) in open ? shown : []" :id="`${id}-${i}`" :key="i" role="option" :aria-selected="o === selected"
          class="flex cursor-pointer items-center justify-between gap-3 rounded-md px-3 py-2.5 sm:py-2"
          :class="i === active && 'bg-subtle'" @pointermove="active = i" @click="choose(i)"
        >
          <span class="min-w-0 break-words">{{ o.label }}</span>
          <Icon v-if="o === selected" name="check" :size="16" />
        </li>
      </ul>
      <p v-if="open && !shown.length" class="px-3 py-2 text-muted">No match.</p>
    </div>
  </div>
</template>
