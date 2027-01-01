<script setup lang="ts">
import { computed, watch } from 'vue'
import { findPack } from '@/packs'
import { useProgressStore } from '@/stores/progress'
import AppToast from './AppToast.vue'

const store = useProgressStore()

const text = computed(() => {
  if (!store.lastChange) return null
  if (store.lastChange.kind === 'deleted-note') return 'Deleted the note'
  const { packId, itemId, value } = store.lastChange
  const name = findPack(packId)?.items.find((item) => item.id === itemId)?.name
  return `${value.done ? 'Ticked' : 'Unticked'} ${name}`
})

watch(
  () => store.lastChange,
  (change, _previous, onCleanup) => {
    if (!change) return
    const timer = setTimeout(store.forgetLastChange, 5000)
    onCleanup(() => clearTimeout(timer))
  },
)
</script>

<template>
  <AppToast :text="text" action="Undo" @action="store.undo()" />
</template>
