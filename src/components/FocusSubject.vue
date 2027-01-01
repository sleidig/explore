<script setup lang="ts">
import { computed } from 'vue'
import { formatDay } from '@/format'
import { isRegion, wikiLinks, type Subject } from '@/packs/subject'
import type { Pack } from '@/packs/types'
import { useProgressStore } from '@/stores/progress'
import FoldButton from './FoldButton.vue'
import SubjectLink from './SubjectLink.vue'
import SubjectNotes from './SubjectNotes.vue'

/** An item or region in focus: like its page, but short. */
const props = defineProps<{
  spaceId: string
  pack: Pack
  subject: Subject
  /** Belongs to the region above it. */
  inRegion: boolean
  open: boolean
}>()
const emit = defineEmits<{ toggle: []; setFocus: [on: boolean] }>()
const store = useProgressStore()

const entry = computed(() => store.entry(props.pack.id, props.subject.id))
const focus = computed(() => store.focusOf(props.pack.id, props.subject.id))
</script>

<template>
  <div class="subject" :class="{ 'in-region': inRegion }">
    <div class="top">
      <component :is="inRegion ? 'h3' : 'h2'">
        <FoldButton :open="open" @click="emit('toggle')">{{ subject.name }}</FoldButton>
      </component>
      <SubjectLink :pack-id="pack.id" :subject="subject" hide-now />
    </div>
    <div v-if="open" class="content">
      <p v-if="!focus?.on" class="muted">
        {{ focus?.by || 'Someone' }} has ended this focus. It stays here until you leave this view.
      </p>
      <div class="state">
        <label v-if="!isRegion(subject)">
          <input
            type="checkbox"
            :checked="entry?.done ?? false"
            :disabled="store.status !== 'ready'"
            :aria-label="`Explored: ${subject.name}`"
            @change="
              store.setDone(pack.id, subject.id, ($event.target as HTMLInputElement).checked)
            "
          />
          <span>
            Explored
            <small v-if="entry?.done">
              {{ formatDay(entry.date) }}{{ entry.by && ` by ${entry.by}` }}
            </small>
          </span>
        </label>
        <small v-else-if="focus?.on">
          Since {{ formatDay(focus.date) }}{{ focus.by && ` by ${focus.by}` }}
        </small>
        <button
          type="button"
          class="quiet"
          :aria-label="`${focus?.on ? 'End focus' : 'Set as current focus'}: ${subject.name}`"
          :disabled="store.status !== 'ready'"
          @click="emit('setFocus', !focus?.on)"
        >
          {{ focus?.on ? 'End focus' : 'Set as current focus' }}
        </button>
      </div>
      <SubjectNotes
        :space-id="spaceId"
        :pack="pack"
        :subject="subject"
        :heading="inRegion ? 'h4' : 'h3'"
        short
      >
        <a
          v-for="link in wikiLinks(subject)"
          :key="link.name"
          class="quiet"
          :href="link.url"
          :aria-label="`${link.name}: ${subject.name}`"
          target="_blank"
          rel="noopener noreferrer"
          >{{ link.name }}</a
        >
      </SubjectNotes>
    </div>
  </div>
</template>

<style scoped>
.subject {
  margin-bottom: 16px;
}
.in-region {
  margin-inline-start: 12px;
}
.top {
  display: flex;
  border-inline-start: 6px solid var(--accent);
  border-bottom: 1px solid var(--line);
  background: var(--card);
}
h2,
h3 {
  flex: 1 1 auto;
  min-width: 0;
  margin: 0;
  font: 700 24px/1.1 var(--condensed);
  overflow-wrap: anywhere;
}
h3 {
  font-size: 21px;
}
.top > a {
  flex: none;
  padding-inline: 12px 4px;
}
.content {
  padding-inline: 4px;
}
.state {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
label {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  cursor: pointer;
}
input {
  flex: none;
  width: 24px;
  height: 24px;
  margin: 0;
  accent-color: #2a8a3e;
}
small {
  overflow-wrap: anywhere;
  color: var(--muted);
  font-size: 13px;
}
.muted {
  margin: 8px 0 0;
}
</style>
