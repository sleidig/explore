<script setup lang="ts">
import { RouterLink } from 'vue-router'
import { topicName } from '@/notes'
import { placeOf } from '@/packs/subject'
import type { Note } from '@/sync/space'
import type { TimelinePlace } from '@/timeline'
import PlaceMark from './PlaceMark.vue'

const props = defineProps<{ place: TimelinePlace; hasAuthors: boolean }>()

/** A few lines are enough, as a tap leads to the whole text. Empty lines would waste them. */
const beginningOf = ({ text }: Note) => text.slice(0, 1000).replace(/\n\s*\n/g, '\n')

function captionOf({ topic, by }: Note): string {
  const name = topicName(props.place.pack.topics ?? [], topic)
  return props.hasAuthors && by ? `${name} · ${by}` : name
}
</script>

<template>
  <li>
    <div class="top">
      <PlaceMark :pack="place.pack" :groups="place.groups" />
      <!-- Inherits the ID of the list from the address. -->
      <RouterLink class="name" :to="placeOf(place.pack.id, place.subject)">{{
        place.subject.name
      }}</RouterLink>
      <small v-if="place.isExplored" class="explored">
        <span aria-hidden="true">✓</span> Explored
      </small>
    </div>
    <figure v-for="[key, note] in place.notes" :key="key">
      <blockquote dir="auto">{{ beginningOf(note) }}</blockquote>
      <figcaption>{{ captionOf(note) }}</figcaption>
    </figure>
  </li>
</template>

<style scoped>
li {
  position: relative;
  padding: 12px 16px 14px;
  border-radius: 8px;
  background: var(--card);
  overflow-wrap: anywhere;
}
.top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 10px;
}
.name {
  min-width: 0;
  color: inherit;
  font: 700 24px/1.15 var(--condensed);
  text-decoration: none;
  scroll-margin-block: 80px 100px;
}
/* Makes the whole card tappable. */
.name::after {
  position: absolute;
  inset: 0;
  border-radius: 8px;
  content: '';
}
.explored {
  color: var(--muted);
}
.explored span {
  color: var(--explored);
}
figure {
  margin: 8px 0 0;
}
figure + figure {
  margin-top: 14px;
}
blockquote {
  display: -webkit-box;
  overflow: hidden;
  margin: 0;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 5;
  white-space: pre-line;
}
figcaption {
  margin-top: 2px;
  color: var(--muted);
  font-size: 13px;
}
</style>
