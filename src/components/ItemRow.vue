<script setup lang="ts">
import { formatDay } from '@/format'
import type { PackGroup, PackItem } from '@/packs/types'
import type { ProgressEntry } from '@/sync/space'
import GroupBadge from './GroupBadge.vue'

defineProps<{
  item: PackItem
  groups: PackGroup[] | undefined
  entry: ProgressEntry | undefined
  disabled: boolean
}>()
const emit = defineEmits<{ toggle: [done: boolean] }>()
</script>

<template>
  <li>
    <label :class="{ done: entry?.done }">
      <input
        type="checkbox"
        :checked="entry?.done ?? false"
        :disabled="disabled"
        @change="emit('toggle', ($event.target as HTMLInputElement).checked)"
      />
      <span class="text">
        <span class="name">{{ item.name }}</span>
        <small v-if="entry?.done">
          Explored {{ formatDay(entry.date)
          }}<template v-if="entry.by"> by {{ entry.by }}</template>
        </small>
      </span>
      <span v-if="groups" class="badges">
        <GroupBadge v-for="group in groups" :key="group.id" :group="group" />
      </span>
    </label>
  </li>
</template>

<style scoped>
label {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 52px;
  padding: 10px 4px;
  border-bottom: 1px solid var(--line);
  cursor: pointer;
}
input {
  flex: none;
  width: 24px;
  height: 24px;
  margin: 0;
  accent-color: #2a8a3e;
  /* Keeps the focused row clear of the sticky controls and the toasts. */
  scroll-margin-block: 130px 100px;
}
.text {
  flex: 1 1 auto;
}
.name {
  display: block;
  font: 700 21px/1.1 var(--condensed);
}
.done .name {
  color: var(--muted);
  text-decoration: line-through 2px;
}
small {
  overflow-wrap: anywhere;
  color: var(--muted);
  font-size: 13px;
}
.badges {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 4px;
}
</style>
