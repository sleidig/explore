<script setup lang="ts">
import { useTemplateRef } from 'vue'
import { exploredText } from '@/statusText'
import type { PackGroup, PackItem } from '@/packs/types'
import type { ProgressEntry } from '@/sync/space'
import GroupBadge from './GroupBadge.vue'
import SubjectLink from './SubjectLink.vue'

defineProps<{
  item: PackItem
  groups: PackGroup[] | undefined
  entry: ProgressEntry | undefined
  disabled: boolean
  /** Set if the items of this pack have pages. */
  pagesIn?: string | undefined
}>()
const emit = defineEmits<{ toggle: [done: boolean]; close: [] }>()

const panel = useTemplateRef('panel')
defineExpose({ top: () => panel.value?.getBoundingClientRect().top ?? Infinity })
</script>

<template>
  <section ref="panel" aria-labelledby="map-panel-title" @keydown.esc="emit('close')">
    <div class="top">
      <h2 id="map-panel-title">{{ item.name }}</h2>
      <button type="button" class="close" aria-label="Close" @click="emit('close')">×</button>
    </div>
    <p>
      <span v-if="groups" class="badges">
        <GroupBadge v-for="group in groups" :key="group.id" :group="group" />
      </span>
      <span aria-live="polite">{{ exploredText(entry) ?? 'Not explored yet' }}</span>
    </p>
    <div class="actions">
      <button
        type="button"
        class="btn toggle"
        :class="{ primary: !entry?.done }"
        :disabled="disabled"
        @click="emit('toggle', !entry?.done)"
      >
        {{ entry?.done ? 'Untick' : 'Tick as explored' }}
      </button>
      <SubjectLink v-if="pagesIn" :pack-id="pagesIn" :subject="item" class="btn">About</SubjectLink>
    </div>
  </section>
</template>

<style scoped>
section {
  margin-top: 8px;
  padding: 6px 14px 14px;
  border: 2px solid var(--line);
  border-radius: 8px;
  background: var(--bg);
  box-shadow: 0 2px 12px rgb(0 0 0 / 25%);
  overflow-wrap: anywhere;
  pointer-events: auto;
}
.top {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
h2 {
  margin: 0;
  font: 700 26px/1.1 var(--condensed);
}
.close {
  flex: none;
  width: 44px;
  height: 44px;
  margin-inline-end: -10px;
  border: 0;
  background: none;
  font-size: 28px;
  line-height: 1;
  cursor: pointer;
}
p {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 10px;
  margin: 0 0 12px;
  color: var(--muted);
  font-size: 14px;
}
.badges {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.actions {
  display: flex;
  gap: 8px;
}
.actions a {
  flex: none;
}
.toggle {
  flex: 1;
  min-height: 52px;
  font: 700 21px/1 var(--condensed);
}
</style>
