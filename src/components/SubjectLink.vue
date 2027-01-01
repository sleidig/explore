<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { plural } from '@/format'
import { placeOf, type Subject } from '@/packs/subject'
import { useProgressStore } from '@/stores/progress'
import NoteCount from './NoteCount.vue'
import NowTag from './NowTag.vue'

/** Leads to where an item or region is described, and shows if there are notes. */
const props = defineProps<{
  packId: string
  subject: Subject
  /** Where it is obvious that this is in focus. */
  hideNow?: boolean
}>()
const store = useProgressStore()

const count = computed(() => store.notesAbout(props.packId, props.subject.id).length)
const isNow = computed(() => !props.hideNow && store.focusOf(props.packId, props.subject.id)?.on)
const label = computed(() =>
  [
    `About ${props.subject.name}`,
    ...(isNow.value ? ['current focus'] : []),
    ...(count.value ? [plural(count.value, 'note')] : []),
  ].join(', '),
)
</script>

<template>
  <!-- Inherits the ID of the list from the address. -->
  <RouterLink :to="placeOf(packId, subject)" :aria-label="label">
    <slot />
    <NowTag v-if="isNow" />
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
