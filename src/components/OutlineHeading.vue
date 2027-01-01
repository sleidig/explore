<script setup lang="ts">
import { computed } from 'vue'
import { plural } from '@/format'
import { groupItems } from '@/packs/filter'
import type { Pack, PackGroup, PackRegion } from '@/packs/types'
import { useProgressStore } from '@/stores/progress'
import FoldButton from './FoldButton.vue'
import GroupBadge from './GroupBadge.vue'
import NoteCount from './NoteCount.vue'
import NowTag from './NowTag.vue'
import ProgressBar from './ProgressBar.vue'

/** Folds a group, a region, or a group that is one region. */
const props = defineProps<{
  pack: Pack
  group?: PackGroup | undefined
  region?: PackRegion | undefined
  open: boolean
}>()
const emit = defineEmits<{ toggle: [] }>()
const store = useProgressStore()

const named = computed(() => (props.group ?? props.region)!)
const items = computed(() => groupItems(props.pack, named.value))
const count = computed(() => store.count(props.pack, items.value))
const isNow = computed(() => !!props.region && store.focusOf(props.pack.id, props.region.id)?.on)
const notes = computed(() =>
  props.region ? store.notesAbout(props.pack.id, props.region.id).length : 0,
)
const label = computed(() =>
  [
    named.value.name,
    `${count.value.done} of ${count.value.total} explored`,
    ...(isNow.value ? ['current focus'] : []),
    ...(notes.value ? [plural(notes.value, 'note')] : []),
  ].join(', '),
)
</script>

<template>
  <component :is="group ? 'h2' : 'h3'">
    <FoldButton :open="open" :aria-label="label" @click="emit('toggle')">
      <span class="name"
        ><GroupBadge v-if="group" :group="group" /><template v-else>{{
          named.name
        }}</template></span
      >
      <NowTag v-if="isNow" />
      <NoteCount :count="notes" />
      <span class="count" :style="{ '--bar': group?.color }">
        {{ count.done }} of {{ count.total }}
        <ProgressBar v-if="group" :value="count.done" :max="count.total" />
      </span>
    </FoldButton>
  </component>
</template>

<style scoped>
h2,
h3 {
  margin: 0;
  border-bottom: 1px solid var(--line);
  background: var(--card);
  font-size: inherit;
  font-weight: 400;
}
.name {
  flex: 1 1 auto;
  min-width: 0;
  overflow-wrap: anywhere;
}
h3 .name {
  font: 700 21px/1.1 var(--condensed);
}
h2 .badge {
  display: inline-block;
  font-size: 19px;
}
.count {
  --bar: var(--sign);
  --track: var(--line);
  flex: none;
  color: var(--muted);
  font-size: 14px;
  text-align: end;
}
h2 .count {
  width: 96px;
}
.count progress {
  height: 6px;
  margin-top: 2px;
}
</style>
