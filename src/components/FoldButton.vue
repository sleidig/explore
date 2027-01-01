<script setup lang="ts">
defineProps<{ open: boolean }>()
</script>

<template>
  <button type="button" :aria-expanded="open">
    <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 2.5 11 8l-6 5.5" /></svg>
    <slot />
  </button>
</template>

<style scoped>
button {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 52px;
  padding: 6px 4px;
  border: 0;
  background: none;
  text-align: start;
  cursor: pointer;
}
svg {
  flex: none;
  width: 18px;
  fill: none;
  stroke: currentcolor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 2.5;
}
[aria-expanded='true'] > svg {
  rotate: 90deg;
}
@media (prefers-reduced-motion: no-preference) {
  svg {
    transition: rotate 0.15s;
  }
}
</style>
