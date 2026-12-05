<script setup lang="ts">
import Icon from './Icon.vue'
defineProps<{ icon: InstanceType<typeof Icon>['$props']['name']; title: string; text?: string }>()
</script>

<template>
  <div class="card flex flex-col items-center px-6 py-12 text-center">
    <span class="mb-3 rounded-lg bg-subtle p-3"><Icon :name="icon" :size="26" /></span>
    <h2>{{ title }}</h2>
    <p v-if="text" class="mt-1 max-w-md text-muted">{{ text }}</p>
    <div class="mt-4 flex flex-wrap justify-center gap-2"><slot /></div>
  </div>
</template>
