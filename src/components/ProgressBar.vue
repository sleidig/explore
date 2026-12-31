<script setup lang="ts">
defineProps<{ value: number; max: number }>()
</script>

<template>
  <progress :value="value" :max="max" />
</template>

<style scoped>
/* Set --bar and --track on the parent to change the colours. */
progress {
  appearance: none;
  display: block;
  width: 100%;
  height: 14px;
  border: 0;
  border-radius: 7px;
  overflow: hidden;
  background: var(--track);
}
progress::-webkit-progress-bar {
  background: transparent;
}
progress::-webkit-progress-value {
  background: var(--bar);
}
progress::-moz-progress-bar {
  background: var(--bar);
}
@media (prefers-reduced-motion: no-preference) {
  progress::-webkit-progress-value {
    transition: inline-size 0.4s;
  }
}
</style>
