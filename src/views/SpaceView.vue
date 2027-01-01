<script setup lang="ts">
import { onBeforeUnmount, watch } from 'vue'
import { RouterView } from 'vue-router'
import { useProgressStore } from '@/stores/progress'
import { useSpacesStore } from '@/stores/spaces'

// Keeps a list open, and with it live sync, while switching between its pages.
const props = defineProps<{ spaceId: string }>()
const spaces = useSpacesStore()
const store = useProgressStore()

watch(
  () => props.spaceId,
  (spaceId) => {
    spaces.setLastOpened(spaceId)
    void store.open(spaceId)
  },
  { immediate: true },
)
onBeforeUnmount(store.close)
</script>

<template>
  <RouterView v-slot="{ Component, route }">
    <!-- Coming back from other pages, search, filters, the map and what is unfolded are as before. -->
    <KeepAlive :include="['ListView', 'TimelineView']">
      <component :is="Component" :key="route.name === 'about' ? route.path : undefined" />
    </KeepAlive>
  </RouterView>
</template>
