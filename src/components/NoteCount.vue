<script setup lang="ts">
/** Only a sign. What it stands next to says it in words. */
defineProps<{ count: number }>()
</script>

<template>
  <span v-if="count" class="note-count" aria-hidden="true">
    <svg viewBox="0 0 16 16"><path d="M2 2h12v9l-3 3H2zM5 6h6M5 9h4" /></svg>{{ count }}
  </span>
</template>

<style scoped>
.note-count {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 14px;
  font-variant-numeric: tabular-nums;
}
svg {
  width: 16px;
  fill: none;
  stroke: currentcolor;
  stroke-width: 1.5;
}
</style>
