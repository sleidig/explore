<script setup lang="ts">
import { computed } from 'vue'
import { plural } from '@/format'
import type { Pack, PackRegion } from '@/packs/types'
import { useProgressStore } from '@/stores/progress'
import AboutSubject from './AboutSubject.vue'
import FoldButton from './FoldButton.vue'
import NoteCount from './NoteCount.vue'

/** What others have on a page: regions show it in the list. */
const props = defineProps<{ pack: Pack; region: PackRegion; heading: 'h3' | 'h4'; open: boolean }>()
const emit = defineEmits<{ toggle: [] }>()
const store = useProgressStore()

const notes = computed(() => store.notesAbout(props.pack.id, props.region.id).length)
const label = computed(
  () =>
    `About this region: ${props.region.name}${notes.value ? `, ${plural(notes.value, 'note')}` : ''}`,
)
</script>

<template>
  <div>
    <FoldButton :open="open" :aria-label="label" @click="emit('toggle')">
      <span>About this region</span>
      <NoteCount :count="notes" />
    </FoldButton>
    <AboutSubject
      v-if="open && store.openId"
      :key="store.openId"
      class="content"
      :space-id="store.openId"
      :pack="pack"
      :subject="region"
      :heading="heading"
    />
  </div>
</template>

<style scoped>
div {
  border-bottom: 1px solid var(--line);
}
.content {
  padding: 0 4px 20px;
  border: 0;
}
</style>
