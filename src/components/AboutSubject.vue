<script setup lang="ts">
import { computed } from 'vue'
import { formatDay } from '@/format'
import { wikiLinks, type Subject } from '@/packs/subject'
import type { Pack } from '@/packs/types'
import { useProgressStore } from '@/stores/progress'
import SubjectNotes from './SubjectNotes.vue'

/** The focus, links and notes of an item or region. Needs a `key` per list, pack and subject. */
const props = defineProps<{
  spaceId: string
  pack: Pack
  subject: Subject
  /** For the topics. */
  heading: 'h2' | 'h3' | 'h4'
}>()
const store = useProgressStore()
const focus = computed(() => store.focusOf(props.pack.id, props.subject.id))
</script>

<template>
  <div>
    <div class="focus">
      <p v-if="focus?.on">
        <strong>Current focus</strong>
        <small>Since {{ formatDay(focus.date) }}{{ focus.by && ` by ${focus.by}` }}</small>
      </p>
      <button
        type="button"
        class="btn"
        :disabled="store.status !== 'ready'"
        @click="store.setFocus(pack.id, subject.id, !focus?.on)"
      >
        {{ focus?.on ? 'End focus' : 'Set as current focus' }}
      </button>
    </div>
    <div class="buttons">
      <a
        v-for="link in wikiLinks(subject)"
        :key="link.name"
        class="btn"
        :href="link.url"
        target="_blank"
        rel="noopener noreferrer"
        >{{ link.name }}</a
      >
    </div>
    <SubjectNotes :space-id="spaceId" :pack="pack" :subject="subject" :heading="heading" />
  </div>
</template>

<style scoped>
.focus {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-block: 8px 16px;
}
p {
  margin: 0;
  padding-inline-start: 12px;
  border-inline-start: 6px solid var(--accent);
}
.focus .btn {
  flex: none;
}
strong {
  display: block;
  font: 700 21px/1.1 var(--condensed);
}
small {
  overflow-wrap: anywhere;
  color: var(--muted);
  font-size: 13px;
}
</style>
