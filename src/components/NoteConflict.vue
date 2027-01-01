<script setup lang="ts">
import { computed } from 'vue'
import type { Note } from '@/sync/space'

/** Says what someone else has done to a note since it is being edited here. */
const props = defineProps<{ before: Note | undefined; now: Note | undefined }>()
const isChanged = computed(() => props.now && props.now.text !== props.before?.text)
</script>

<template>
  <!-- The status element always exists: screen readers only announce changes inside of it. -->
  <div role="status">
    <p v-if="!now">
      Someone has deleted this note meanwhile. Saving brings it back with your text.
    </p>
    <template v-else-if="isChanged">
      <p>
        {{ now.edited?.by || 'Someone' }} has changed this note meanwhile. Saving replaces this
        version:
      </p>
      <blockquote dir="auto">{{ now.text }}</blockquote>
    </template>
  </div>
</template>

<style scoped>
p {
  margin: 8px 0;
}
blockquote {
  max-height: 30svh;
  margin: 8px 0;
  padding-inline-start: 12px;
  border-inline-start: 3px solid var(--line);
  overflow: auto;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}
</style>
