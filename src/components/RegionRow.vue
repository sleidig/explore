<script setup lang="ts">
import { computed } from 'vue'
import { groupItems } from '@/packs/filter'
import type { Pack, PackRegion } from '@/packs/types'
import { useProgressStore } from '@/stores/progress'
import SubjectLink from './SubjectLink.vue'

/** The heading of a region in the list, which leads to its page. */
const props = defineProps<{ pack: Pack; region: PackRegion }>()
const store = useProgressStore()
const count = computed(() => store.count(props.pack, groupItems(props.pack, props.region)))
</script>

<template>
  <h2>
    <SubjectLink :pack-id="pack.id" :subject="region">
      <span class="name">{{ region.name }}</span>
      <small>{{ count.done }} of {{ count.total }}</small>
    </SubjectLink>
  </h2>
</template>

<style scoped>
h2 {
  margin: 0;
  border-bottom: 1px solid var(--line);
}
a {
  min-height: 52px;
  padding-inline: 12px 4px;
  background: var(--card);
}
.name {
  flex: 1 1 auto;
  font: 700 21px/1.1 var(--condensed);
}
small {
  flex: none;
  color: var(--muted);
  font-size: 14px;
  font-weight: 400;
}
</style>
