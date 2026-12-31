<script setup lang="ts">
import { computed } from 'vue'
import { groupItems } from '@/packs/filter'
import type { Pack } from '@/packs/types'
import { useProgressStore } from '@/stores/progress'
import GroupBadge from './GroupBadge.vue'
import ProgressBar from './ProgressBar.vue'

const props = defineProps<{ pack: Pack; selected: string | null }>()
const emit = defineEmits<{ toggle: [groupId: string] }>()
const store = useProgressStore()

const groups = computed(() =>
  (props.pack.groups ?? []).map((group) => ({ group, items: groupItems(props.pack, group) })),
)
const cards = computed(() =>
  groups.value.map(({ group, items }) => ({ group, count: store.count(props.pack, items) })),
)
</script>

<template>
  <div v-if="cards.length" class="cards" role="group" aria-label="Show only one group">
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
