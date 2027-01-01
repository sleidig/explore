<script setup lang="ts">
// Also stands in for the map itself, and then gets the map's properties.
defineOptions({ inheritAttrs: false })
</script>

<template>
  <p :class="$attrs.class" role="status">Loading map…</p>
</template>

<style scoped>
p {
  display: grid;
  flex: 1;
  place-content: center;
  margin: 0;
  background: var(--map-ground);
}
</style>
