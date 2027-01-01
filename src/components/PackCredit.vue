<script setup lang="ts">
import { computed } from 'vue'
import { splitLinks } from '@/map/credit'

const props = defineProps<{ text: string }>()
const parts = computed(() => splitLinks(props.text))
</script>

<template>
  <p>
    <template v-for="(part, index) in parts" :key="index">
      <a v-if="part.url" :href="part.url" target="_blank" rel="noopener noreferrer">{{
        part.text
      }}</a>
      <template v-else>{{ part.text }}</template>
    </template>
  </p>
</template>

<style scoped>
p {
  color: var(--muted);
  font-size: 12px;
  overflow-wrap: anywhere;
}
a {
  color: inherit;
}
</style>
