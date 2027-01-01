<script setup lang="ts">
import { computed } from 'vue'
import { plural } from '@/format'
import { selectPacks } from '@/packs'
import type { Changes } from '@/sync/compare'

const props = defineProps<{ changes: Changes }>()

const titles = (ids: string[]) => selectPacks(ids).map((pack) => pack.title)

const lines = computed(() => {
  const { added, changed, unticked, newName, packsAdded, packsRemoved } = props.changes
  const { notesAdded, notesChanged, notesDeleted, focusChanged } = props.changes
  const news = [
    ...(added ? [plural(added, 'explored place')] : []),
    ...(notesAdded ? [plural(notesAdded, 'note')] : []),
  ]
  return [
    ...(news.length ? [`Adds ${news.join(' and ')}`] : []),
    ...(changed ? [`Changes the date or name of ${plural(changed, 'place')}`] : []),
    ...(unticked ? [`Unticks ${plural(unticked, 'place')}`] : []),
    ...(notesChanged ? [`Changes ${plural(notesChanged, 'note')}`] : []),
    ...(notesDeleted ? [`Deletes ${plural(notesDeleted, 'note')}`] : []),
    ...(focusChanged ? ['Changes what you are exploring now'] : []),
    ...(newName === null ? [] : [`Renames the list to “${newName}”`]),
    ...titles(packsAdded).map((title) => `Shows ${title}`),
    ...titles(packsRemoved).map((title) => `Hides ${title}`),
  ]
})
</script>

<template>
  <ul>
    <li v-for="line in lines" :key="line">{{ line }}</li>
  </ul>
</template>
