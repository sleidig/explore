<script setup lang="ts">
import { RouterLink, useRouter } from 'vue-router'

defineProps<{ name: string | undefined }>()
const router = useRouter()

/** Like the back button if possible: shows the same part of the list, at the same position. */
function goBack(event: MouseEvent, navigate: (event: MouseEvent) => void) {
  const previous: unknown = window.history.state?.back
  const isNewTab = event.ctrlKey || event.metaKey || event.shiftKey
  const cameFromList = typeof previous === 'string' && router.resolve(previous).name === 'list'
  if (isNewTab || !cameFromList) return navigate(event)
  event.preventDefault()
  router.back()
}
</script>

<template>
  <!-- Inherits the ID of the list from the address. -->
  <RouterLink v-slot="{ href, navigate }" :to="{ name: 'list' }" custom>
    <a :href="href" @click="goBack($event, navigate)">
      <span aria-hidden="true">‹</span><span class="name">{{ name ?? 'Back' }}</span>
    </a>
  </RouterLink>
</template>

<style scoped>
a {
  display: flex;
  align-items: center;
  gap: 6px;
  width: fit-content;
  max-width: 100%;
  min-height: 44px;
  color: inherit;
}
.name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
