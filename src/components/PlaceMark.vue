<script setup lang="ts">
import { computed } from 'vue'
import type { Pack, PackGroup } from '@/packs/types'
import GroupBadge from './GroupBadge.vue'

/** The groups of a place in little room: names of lines, or a dot in the colour of a continent. */
const props = defineProps<{ pack: Pack; groups: PackGroup[] }>()

const MAX_LENGTH = 7
// The same for the whole pack, or places with and without a name would be mixed.
const hasShortNames = computed(() =>
  props.pack.groups?.every(({ name }) => name.length <= MAX_LENGTH),
)
</script>

<template>
  <span v-if="groups.length" class="mark">
    <template v-for="group in groups" :key="group.id">
      <GroupBadge v-if="hasShortNames" :group="group" />
      <span v-else class="dot" :style="{ background: group.color }" aria-hidden="true" />
    </template>
  </span>
</template>

<style scoped>
.mark {
  display: inline-flex;
  flex: none;
  flex-wrap: wrap;
  align-items: center;
  gap: 3px;
  max-width: 100%;
}
.badge {
  min-width: 26px;
  padding: 3px 5px;
}
.dot {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: var(--muted);
}
</style>
