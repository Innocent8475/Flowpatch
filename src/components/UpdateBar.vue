<script setup lang="ts">
import { useRegisterSW } from 'virtual:pwa-register/vue'
import { watch } from 'vue'

// A new version waits until the person chooses, so a running job is never interrupted.
const { needRefresh, offlineReady, updateServiceWorker } = useRegisterSW()
const dismiss = () => { needRefresh.value = offlineReady.value = false }
// The offline notice is informational, so it leaves on its own.
watch(offlineReady, ready => ready && setTimeout(() => { offlineReady.value = false }, 3000))
</script>

<template>
  <div v-if="needRefresh || offlineReady" class="card fixed inset-x-4 bottom-20 z-30 mx-auto flex max-w-md items-center gap-3 p-3 md:bottom-4" role="status">
    <span class="grow">{{ needRefresh ? 'A new version is available.' : 'Ready to work offline.' }}</span>
    <button v-if="needRefresh" type="button" class="btn btn-primary" @click="updateServiceWorker()">Update</button>
    <button type="button" class="btn" @click="dismiss">{{ needRefresh ? 'Later' : 'OK' }}</button>
  </div>
</template>
