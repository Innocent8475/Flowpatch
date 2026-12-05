<script setup lang="ts">
import { onMounted, useId, useTemplateRef } from 'vue'
import Icon from './Icon.vue'

defineProps<{ title: string; wide?: boolean }>()
const emit = defineEmits<{ close: [] }>()
const el = useTemplateRef<HTMLDialogElement>('el')
const id = useId()
// Native <dialog> gives focus trapping, Escape and focus restore.
onMounted(() => el.value?.showModal())
</script>

<template>
  <dialog
    ref="el" :aria-labelledby="id"
    class="m-auto mb-0 max-h-[92dvh] w-full max-w-none flex-col rounded-t-2xl border border-line p-0 open:flex sm:mb-auto sm:w-[calc(100%-2rem)] sm:rounded-xl"
    :class="wide ? 'sm:max-w-4xl' : 'sm:max-w-md'"
    @cancel.prevent="emit('close')" @click.self="emit('close')"
  >
    <header class="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
      <h2 :id="id" class="min-w-0 truncate">{{ title }}</h2>
      <button type="button" class="btn btn-ghost btn-icon" aria-label="Close" @click="emit('close')"><Icon name="close" /></button>
    </header>
    <div class="min-h-0 overflow-auto p-4"><slot /></div>
    <footer v-if="$slots.footer" class="flex flex-wrap justify-end gap-2 border-t border-line px-4 py-3 pb-[max(.75rem,env(safe-area-inset-bottom))]">
      <slot name="footer" />
    </footer>
  </dialog>
</template>
