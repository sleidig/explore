<script setup lang="ts">
import type { PlaceChange } from '@/changes'

defineProps<{ change: PlaceChange; showTime: boolean }>()
</script>

<template>
  <li>
    <span class="mark" :class="{ done: change.entry.done }" aria-hidden="true">
      {{ change.entry.done ? '✓' : '' }}
    </span>
    <span class="text">
      <span class="name">{{ change.item.name }}</span>
      <small>
        {{ change.entry.done ? 'Explored' : 'Unticked'
        }}<template v-if="change.entry.by"> by {{ change.entry.by }}</template> ·
        {{ change.pack.title }}
      </small>
    </span>
    <time v-if="showTime && change.entry.time">{{ change.entry.time.slice(0, 5) }}</time>
  </li>
</template>

<style scoped>
li {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 52px;
  padding: 8px 4px;
  border-bottom: 1px solid var(--line);
}
.mark {
  flex: none;
  width: 24px;
  height: 24px;
  border: 2px solid var(--muted);
  border-radius: 50%;
  font: 700 15px/20px system-ui;
  text-align: center;
}
.mark.done {
  border-color: #2a8a3e;
  background: #2a8a3e;
  color: #fff;
}
.text {
  flex: 1 1 auto;
  min-width: 0;
  overflow-wrap: anywhere;
}
.name {
  display: block;
  font: 700 21px/1.1 var(--condensed);
}
small,
time {
  color: var(--muted);
  font-size: 13px;
}
time {
  flex: none;
  font-variant-numeric: tabular-nums;
}
</style>
