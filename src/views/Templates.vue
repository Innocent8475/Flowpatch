<script setup lang="ts">
import Icon from '../components/Icon.vue'
import { useActions } from '../composables/actions'
import { templates } from '../templates'

const { newWorkflow } = useActions()
</script>

<template>
  <div class="space-y-4">
    <div><h1>Templates</h1><p class="text-muted">Each one creates an editable workflow. Nothing runs until you choose the files and press Run.</p></div>
    <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <article v-for="t in templates" :key="t.id" class="card flex flex-col p-4">
        <Icon name="templates" :size="24" />
        <h2 class="mt-3">{{ t.name }}</h2>
        <p class="mt-1 grow text-muted">{{ t.description }}</p>
        <button type="button" class="btn mt-4" @click="newWorkflow(undefined, t.id)">Use template</button>
      </article>
    </div>
  </div>
</template>
