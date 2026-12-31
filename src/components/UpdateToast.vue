<script setup lang="ts">
import { onScopeDispose } from 'vue'
import { useRegisterSW } from 'virtual:pwa-register/vue'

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
  <div v-if="needRefresh" class="toast" role="status">
    <span>New version available</span>
    <button type="button" @click="reload">Reload</button>
  </div>
</template>

<style scoped>
.toast {
  position: fixed;
  inset-inline: 16px;
  bottom: calc(16px + env(safe-area-inset-bottom));
  max-width: 400px;
  margin-inline: auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 14px;
  border-radius: 8px;
  background: var(--ink);
  color: var(--bg);
}
button {
  min-height: 44px;
  padding: 8px 16px;
  border: 0;
  border-radius: 6px;
  background: var(--accent);
  color: #111;
  font-weight: 600;
}
</style>
