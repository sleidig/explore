<script setup lang="ts">
import { computed } from 'vue'
import { statusText, syncText } from '@/statusText'
import { useProgressStore } from '@/stores/progress'
import { useSpacesStore } from '@/stores/spaces'

// What the open list is doing: a problem on this device, or how it syncs.
const store = useProgressStore()
const spaces = useSpacesStore()

const text = computed(() => {
  if (store.status !== 'ready' && store.status !== 'waiting') return statusText[store.status]
  return syncText(store.liveStatus, spaces.find(store.openId ?? ''))
})
</script>

<template>
  <span role="status">
    <span
      v-if="store.liveStatus"
      class="dot"
      :class="{ connected: store.liveStatus.state === 'connected' }"
      aria-hidden="true"
    />
    {{ text }}
  </span>
</template>

<style scoped>
.dot {
  display: inline-block;
  width: 10px;
  height: 10px;
  margin-inline-end: 2px;
  border: 2px solid currentcolor;
  border-radius: 50%;
}
.dot.connected {
  border-color: #46c065;
  background: #46c065;
}
</style>
