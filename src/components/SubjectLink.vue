<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { plural } from '@/format'
import type { Subject } from '@/packs/subject'
import { useProgressStore } from '@/stores/progress'
import NoteCount from './NoteCount.vue'

/** Leads to the page of an item or region, and shows if there are notes. */
const props = defineProps<{ packId: string; subject: Subject }>()
const store = useProgressStore()

const count = computed(() => store.notesAbout(props.packId, props.subject.id).length)
const label = computed(
  () => `About ${props.subject.name}${count.value ? `, ${plural(count.value, 'note')}` : ''}`,
)
</script>

<template>
  <!-- Inherits the ID of the list from the address. -->
  <RouterLink :to="{ name: 'about', params: { packId, subject: subject.id } }" :aria-label="label">
    <slot />
    <NoteCount :count="count" />
    <span class="arrow" aria-hidden="true">›</span>
  </RouterLink>
</template>

<style scoped>
a {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  min-width: 48px;
  min-height: 44px;
  color: inherit;
  text-decoration: none;
}
.arrow {
  font: 400 26px/1 system-ui;
}
</style>
