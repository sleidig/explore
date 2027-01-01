<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import type { Change } from '@/changes'
import { formatDay } from '@/format'
import { topicName } from '@/notes'
import { hasPages, placeOf } from '@/packs/subject'

const props = defineProps<{ change: Change; showTime: boolean }>()

const marks: Record<Change['what'], string> = {
  explored: '✓',
  redated: '',
  unticked: '',
  added: '',
  edited: '',
  started: '▸',
  ended: '■',
}

const about = computed(() => {
  const { what, note, newDate = '', pack, by } = props.change
  const inTopic = note && `Note in ${topicName(pack.topics ?? [], note.topic)}`
  const texts: Record<Change['what'], string | undefined> = {
    explored: 'Explored',
    redated: `Date changed to ${formatDay(newDate)}`,
    unticked: 'Unticked',
    added: inTopic,
    edited: `${inTopic}, edited`,
    started: 'Focus set',
    ended: 'Focus ended',
  }
  return `${texts[what]}${by && ` by ${by}`} · ${pack.title}`
})
</script>

<template>
  <li>
    <span class="mark" :class="change.what" aria-hidden="true">
      <svg v-if="change.note" viewBox="0 0 16 16"><path d="M2 2h12v9l-3 3H2zM5 6h6M5 9h4" /></svg>
      <svg v-else-if="change.what === 'redated'" viewBox="0 0 16 16">
        <path d="M2 3h12v11H2zM2 6.5h12M5 1v3M11 1v3" />
      </svg>
      <template v-else>{{ marks[change.what] }}</template>
    </span>
    <span class="text">
      <!-- Inherits the ID of the list from the address. -->
      <RouterLink
        v-if="hasPages(change.pack)"
        class="name"
        :to="placeOf(change.pack.id, change.subject)"
        >{{ change.subject.name }}</RouterLink
      >
      <span v-else class="name">{{ change.subject.name }}</span>
      <!-- Cut off after two lines. Nobody needs more of a long text here. -->
      <span v-if="change.note" class="note" dir="auto">{{ change.note.text.slice(0, 300) }}</span>
      <small>{{ about }}</small>
    </span>
    <time v-if="showTime && change.time">{{ change.time.slice(0, 5) }}</time>
  </li>
</template>

<style scoped>
li {
  position: relative;
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 52px;
  padding: 8px 4px;
  border-bottom: 1px solid var(--line);
}
.mark {
  flex: none;
  width: 24px;
  height: 24px;
  border: 2px solid var(--muted);
  border-radius: 50%;
  font: 700 15px/20px system-ui;
  text-align: center;
}
.mark.explored {
  border-color: #2a8a3e;
  background: #2a8a3e;
  color: #fff;
}
.mark.started {
  border-color: var(--accent);
  background: var(--accent);
  color: #111;
}
.mark.ended {
  color: var(--muted);
  font-size: 9px;
}
.mark.redated,
.mark.added,
.mark.edited {
  border: 0;
}
svg {
  display: block;
  fill: none;
  stroke: currentcolor;
  stroke-width: 1.5;
}
.text {
  flex: 1 1 auto;
  min-width: 0;
  overflow-wrap: anywhere;
}
.name {
  display: block;
  color: inherit;
  font: 700 21px/1.1 var(--condensed);
  text-decoration: none;
}
/* Makes the whole row tappable. */
a.name::after {
  position: absolute;
  inset: 0;
  content: '';
}
.note {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}
small,
time {
  color: var(--muted);
  font-size: 13px;
}
time {
  flex: none;
  font-variant-numeric: tabular-nums;
}
</style>
