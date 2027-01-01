<script setup lang="ts">
import { computed, useTemplateRef } from 'vue'
import { useSelectedInView } from '@/composables/useSelectedInView'
import { groupItems } from '@/packs/filter'
import type { Pack } from '@/packs/types'
import { useProgressStore } from '@/stores/progress'
import GroupBadge from './GroupBadge.vue'
import ProgressBar from './ProgressBar.vue'

const props = defineProps<{
  pack: Pack
  selected: string | null
  /** In one row that scrolls sideways. */
  compact?: boolean
}>()
const emit = defineEmits<{ toggle: [groupId: string] }>()
const store = useProgressStore()
useSelectedInView(useTemplateRef('row'), '[aria-pressed=true]', () => props.compact)

const groups = computed(() =>
  (props.pack.groups ?? []).map((group) => ({ group, items: groupItems(props.pack, group) })),
)
const cards = computed(() =>
  groups.value.map(({ group, items }) => ({ group, count: store.count(props.pack, items) })),
)
</script>

<template>
  <div
    v-if="cards.length"
    ref="row"
    class="cards"
    :class="{ compact }"
    role="group"
    aria-label="Show only one group"
  >
    <button
      v-for="{ group, count } in cards"
      :key="group.id"
      type="button"
      :aria-pressed="selected === group.id"
      @click="emit('toggle', group.id)"
    >
      <GroupBadge :group="group" />
      <span class="count" :style="{ '--bar': group.color }">
        {{ count.done }} / {{ count.total }}
        <ProgressBar :value="count.done" :max="count.total" aria-hidden="true" />
      </span>
    </button>
  </div>
</template>

<style scoped>
.cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(140px, 100%), 1fr));
  gap: 8px;
  margin-block: 18px;
}
/* Goes up to the edge of the screen, to show that there is more. */
.cards.compact {
  display: flex;
  margin: 10px -16px;
  padding-inline: 16px;
  overflow-x: auto;
  scroll-padding-inline: 16px;
  scrollbar-width: none;
}
@media (pointer: fine) {
  .cards.compact {
    scrollbar-width: thin;
  }
}
.compact button {
  flex: none;
  flex-wrap: nowrap;
  min-width: 124px;
  white-space: nowrap;
}
.compact .badge {
  flex: none;
}
button {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 10px;
  min-height: 44px;
  padding: 8px 10px;
  border: 2px solid var(--line);
  border-radius: 8px;
  background: var(--card);
  text-align: start;
  cursor: pointer;
}
button[aria-pressed='true'] {
  border-color: var(--ink);
}
.count {
  --bar: var(--sign);
  --track: var(--line);
  flex: 1 1 50px;
  color: var(--muted);
  font-size: 13px;
}
.count progress {
  height: 6px;
  margin-top: 4px;
}
</style>
