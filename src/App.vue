<script setup lang="ts">
import { RouterView } from 'vue-router'
import UpdateToast from '@/components/UpdateToast.vue'
import { useProgressStore } from '@/stores/progress'

void useProgressStore().load()

const commit = __APP_COMMIT__
const built = new Date(__BUILD_DATE__).toLocaleString(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
})
</script>

<template>
  <RouterView />
  <footer class="wrap">
    Test version: ticks may still be lost. Build {{ commit }}, {{ built }}
  </footer>
  <UpdateToast />
</template>

<style scoped>
footer {
  padding-block: 28px 80px;
  color: var(--muted);
  font-size: 13px;
}
</style>
