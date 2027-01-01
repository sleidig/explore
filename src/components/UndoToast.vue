<script setup lang="ts">
import { computed, watch } from 'vue'
import { describeChange, type Change } from '@/changes'
import { useProgressStore } from '@/stores/progress'
import AppToast from './AppToast.vue'

const store = useProgressStore()

const verbs: Partial<Record<Change['what'], string>> = {
  explored: 'Ticked',
  redated: 'Changed the date of',
  unticked: 'Unticked',
  started: 'Set the focus on',
  ended: 'Ended the focus on',
}

const text = computed(() => {
  if (!store.lastChange) return null
  const { map, key, value } = store.lastChange
  if (!value) return 'Deleted the note'
  const change = describeChange(store.enabledPacks, `${map}/${key}`, value)
  if (!change) return null
  const done = `${verbs[change.what]} ${change.subject.name}`
  const hasNotes = store.notesAbout(change.pack.id, change.subject.id).length > 0
  return change.what === 'ended' && hasNotes ? `${done}. Its notes stay.` : done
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
