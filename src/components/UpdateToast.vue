<script setup lang="ts">
import { onScopeDispose } from 'vue'
import { useRegisterSW } from 'virtual:pwa-register/vue'
import AppToast from './AppToast.vue'

let registration: ServiceWorkerRegistration | undefined

const { needRefresh, updateServiceWorker } = useRegisterSW({
  onRegisteredSW(_url, reg) {
    registration = reg
  },
  // Reloading is left to reload() below, so that other open tabs aren't reloaded mid-use.
  onNeedReload() {},
})

// The plugin only reloads pages that a service worker already controls, which isn't the case on the
// very first visit. So wait for the new version to become active ourselves.
function reload() {
  const waiting = registration?.waiting
  if (!waiting) {
    // Already activated from another tab.
    location.reload()
    return
  }
  waiting.addEventListener('statechange', () => {
    if (waiting.state === 'activated') location.reload()
  })
  void updateServiceWorker()
}

// Installed apps can stay open for days, so also look for updates when returning to the app.
function checkForUpdate() {
  if (document.visibilityState === 'visible' && navigator.onLine) {
    registration?.update().catch(() => {})
  }
}
document.addEventListener('visibilitychange', checkForUpdate)
onScopeDispose(() => document.removeEventListener('visibilitychange', checkForUpdate))
</script>

<template>
  <AppToast :text="needRefresh ? 'New version available' : null" action="Reload" @action="reload" />
</template>
