<script setup lang="ts">
import LinkedText from './LinkedText.vue'

defineProps<{ text: string }>()
</script>

<template>
  <p><LinkedText :text="text" /></p>
</template>

<style scoped>
p {
  color: var(--muted);
  font-size: 12px;
  overflow-wrap: anywhere;
}
</style>
