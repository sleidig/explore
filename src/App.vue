<script setup lang="ts">
import { RouterView } from 'vue-router'
import IncomingToast from '@/components/IncomingToast.vue'
import UndoToast from '@/components/UndoToast.vue'
import UpdateToast from '@/components/UpdateToast.vue'
import { formatDay } from '@/format'

const commit = __APP_COMMIT__
const built = formatDay(__BUILD_DATE__.slice(0, 10))
</script>

<template>
  <RouterView />
  <footer class="wrap">
    Test version: ticks and notes may still be lost. To keep a backup, share your list as a file
    (see “All lists”). Build {{ commit }}, {{ built }}
  </footer>
  <div class="toasts">
    <!-- Undo comes last, so that it never moves. -->
    <UpdateToast />
    <IncomingToast />
    <UndoToast />
    <div id="bottom-panel"></div>
  </div>
</template>

<style scoped>
footer {
  /* Room for two toasts, so that they never cover the last rows for good. */
  padding-block: 8px calc(150px + env(safe-area-inset-bottom));
  color: var(--muted);
  font-size: 13px;
}
.toasts {
  position: fixed;
  z-index: 2;
  inset-inline: 16px;
  bottom: calc(16px + env(safe-area-inset-bottom));
  max-width: 400px;
  margin-inline: auto;
  pointer-events: none;
}
</style>
