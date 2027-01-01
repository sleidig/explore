<script setup lang="ts">
import { computed, watch } from 'vue'
import { describeChange, type Change } from '@/changes'
import { useProgressStore } from '@/stores/progress'
import AppToast from './AppToast.vue'

const store = useProgressStore()

const verbs: Partial<Record<Change['what'], string>> = {
  explored: 'Ticked',
  unticked: 'Unticked',
  started: 'Started exploring',
  ended: 'Stopped exploring',
}

const text = computed(() => {
  if (!store.lastChange) return null
  const { map, key, value } = store.lastChange
  if (!value) return 'Deleted the note'
  const change = describeChange(store.enabledPacks, `${map}/${key}`, value)
  return change ? `${verbs[change.what]} ${change.subject.name}` : null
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
