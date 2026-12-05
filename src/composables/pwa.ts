import { computed, ref, shallowRef } from 'vue'

interface InstallPrompt extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const deferred = shallowRef<InstallPrompt | null>(null)
const installed = ref(matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true)

// The browser may fire this before any component mounts, so listen at import time.
addEventListener('beforeinstallprompt', e => {
  e.preventDefault()
  deferred.value = e as InstallPrompt
})
addEventListener('appinstalled', () => {
  installed.value = true
  deferred.value = null
})

export function useInstall() {
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent)
  async function install() {
    const event = deferred.value
    if (!event) return
    await event.prompt()
    await event.userChoice
    deferred.value = null
  }
  return { installed, ios, canInstall: computed(() => !!deferred.value), install }
}
