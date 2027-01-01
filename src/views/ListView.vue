<script setup lang="ts">
import { computed, onBeforeUnmount, watch, watchEffect } from 'vue'
import { useRouter } from 'vue-router'
import ListHeader from '@/components/ListHeader.vue'
import PackList from '@/components/PackList.vue'
import { findPack } from '@/packs'
import { useProgressStore } from '@/stores/progress'
import { useSpacesStore } from '@/stores/spaces'

const props = defineProps<{ spaceId: string; packId?: string }>()
const router = useRouter()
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

async function cancelJoining() {
  store.close()
  await spaces.remove(props.spaceId)
  await router.replace({ name: 'overview' })
}

const pack = computed(() => {
  const isEnabled = store.enabledPacks.some(({ id }) => id === props.packId)
  // Until the list is loaded, trust the address: this avoids a flash of an empty page.
  return isEnabled || !store.enabledPacks.length ? findPack(props.packId ?? '') : undefined
})

watchEffect(() => {
  const first = store.enabledPacks[0]
  if (first && !pack.value) void router.replace({ params: { packId: first.id } })
})
</script>

<template>
  <ListHeader :pack="pack" />
  <main v-if="store.status === 'waiting'" class="wrap page">
    <h2>Waiting for someone who has this list to open the app</h2>
    <p>
      Then it appears here by itself. You can close the app meanwhile, but both of you need to have
      the list open at the same time once.
    </p>
    <p class="muted">Doesn’t it work? Ask for the list as a file and import it.</p>
    <div class="buttons">
      <button type="button" class="btn" @click="cancelJoining">Cancel joining</button>
    </div>
  </main>
  <PackList v-else-if="pack" :pack="pack" />
  <main v-else-if="store.status === 'ready'" class="wrap page">
    <p>This version of the app has nothing to show for this list. Please update the app.</p>
  </main>
</template>

<style scoped>
h2 {
  margin: 0 0 8px;
  font: 700 26px/1.1 var(--condensed);
}
</style>
