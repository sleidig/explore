<script setup lang="ts">
import { computed, onActivated, shallowRef } from 'vue'
import { RouterLink, useRoute, useRouter, type RouteLocationRaw } from 'vue-router'
import { findPack } from '@/packs'
import { findSubject } from '@/packs/subject'

/** Leads back to where someone came from, if it was another page of the same list. */
const props = defineProps<{ name: string | undefined }>()
const route = useRoute()
const router = useRouter()

const previous = shallowRef(findPrevious())
// The page may have been kept from another visit, when someone came from elsewhere.
onActivated(() => (previous.value = findPrevious()))
// Inherits the ID of the list from the address.
const target = computed<RouteLocationRaw>(() => previous.value?.fullPath ?? { name: 'list' })

function findPrevious() {
  const path: unknown = window.history.state?.back
  if (typeof path !== 'string') return undefined
  const location = router.resolve(path)
  const isSameList = location.params.spaceId === route.params.spaceId
  return isSameList && ['list', 'about', 'timeline', 'changes'].includes(String(location.name))
    ? location
    : undefined
}

function label(): string | undefined {
  if (previous.value?.name === 'timeline') return 'Timeline'
  if (previous.value?.name === 'changes') return 'Recent changes'
  const { packId, subject } = previous.value?.params ?? {}
  const pack = subject ? findPack(String(packId)) : undefined
  return (pack && findSubject(pack, String(subject))?.name) ?? props.name
}

/** Like the back button if possible: shows the same part of the list, at the same position. */
function goBack(event: MouseEvent, navigate: (event: MouseEvent) => void) {
  const isNewTab = event.ctrlKey || event.metaKey || event.shiftKey
  if (isNewTab || !previous.value) return navigate(event)
  event.preventDefault()
  router.back()
}
</script>

<template>
  <RouterLink v-slot="{ href, navigate }" :to="target" custom>
    <a :href="href" @click="goBack($event, navigate)">
      <span aria-hidden="true">‹</span><span class="name">{{ label() ?? 'Back' }}</span>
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
