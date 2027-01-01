<script setup lang="ts">
import { formatMonth } from '@/format'
import type { Pack } from '@/packs/types'
import PackCredit from './PackCredit.vue'

defineProps<{ pack: Pack }>()
</script>

<template>
  <details>
    <summary>About this list (as of {{ formatMonth(pack.asOf) }})</summary>
    <p>{{ pack.description }}</p>
    <ul v-if="pack.notes?.length">
      <li v-for="note in pack.notes" :key="note">{{ note }}</li>
    </ul>
    <PackCredit v-if="pack.attribution" :text="pack.attribution" />
  </details>
</template>

<style scoped>
details {
  margin-top: 16px;
  color: var(--muted);
  font-size: 13px;
}
summary {
  padding-block: 12px;
  cursor: pointer;
}
p,
ul {
  margin: 0 0 8px;
}
ul {
  padding-inline-start: 20px;
}
</style>
