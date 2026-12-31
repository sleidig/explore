<script setup lang="ts">
import { RouterLink } from 'vue-router'
</script>

<template>
  <RouterLink :to="{ name: 'overview' }"><span aria-hidden="true">‹ </span>All lists</RouterLink>
</template>

<style scoped>
a {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  color: inherit;
}
</style>
