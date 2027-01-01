<script setup lang="ts">
import { computed } from 'vue'
import { splitLinks } from '@/links'

/** Plain text in which web addresses are links. */
const props = defineProps<{ text: string }>()
const parts = computed(() => splitLinks(props.text))
</script>

<template>
  <template v-for="(part, index) in parts" :key="index">
    <a v-if="part.url" :href="part.url" target="_blank" rel="noopener noreferrer">{{
      part.text
    }}</a>
    <template v-else>{{ part.text }}</template>
  </template>
</template>

<style scoped>
a {
  color: inherit;
}
</style>
