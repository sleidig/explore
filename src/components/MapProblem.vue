<script setup lang="ts">
import { RouterLink } from 'vue-router'

// Also stands in for the map itself, and then gets the map's properties.
defineOptions({ inheritAttrs: false })
</script>

<template>
  <div class="problem" :class="$attrs.class" role="alert">
    <p>The map can’t be shown here. Everything works in the list, though.</p>
    <RouterLink class="btn primary" :to="{ query: { view: 'all' } }">Open the list</RouterLink>
  </div>
</template>

<style scoped>
.problem {
  display: grid;
  flex: 1;
  place-content: center;
  justify-items: center;
  padding: 16px;
  background: var(--map-ground);
  text-align: center;
}
</style>
