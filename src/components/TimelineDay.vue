<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef } from 'vue'
import { RouterLink } from 'vue-router'
import { formatWeekday } from '@/format'
import { hasPages, placeOf } from '@/packs/subject'
import { useProgressStore } from '@/stores/progress'
import type { TimelineDay, TimelinePlace } from '@/timeline'
import PlaceMark from './PlaceMark.vue'
import TimelineStory from './TimelineStory.vue'

const props = defineProps<{ day: TimelineDay }>()
const emit = defineEmits<{ changeDate: [place: TimelinePlace, button: HTMLElement] }>()
const store = useProgressStore()

const SHOWN = 12
/** Hiding fewer than this would save no room. */
const MIN_HIDDEN = 3

const isUnfolded = ref(false)
const shown = computed(() => {
  const { ticked } = props.day
  const isShort = ticked.length < SHOWN + MIN_HIDDEN
  return isUnfolded.value || isShort ? ticked : ticked.slice(0, SHOWN)
})
const hidden = computed(() => props.day.ticked.length - shown.value.length)

const list = useTemplateRef('list')
async function unfold() {
  isUnfolded.value = true
  await nextTick()
  // The button is gone, so go on with what has taken its place.
  const first = list.value?.children[SHOWN]
  if (first instanceof HTMLElement) first.focus({ preventScroll: true })
}
</script>

<template>
  <li class="day" :class="{ dated: day.date }">
    <span v-if="day.date" class="stop" aria-hidden="true" />
    <h3 v-if="day.date">
      <time :datetime="day.date">
        <span class="number">{{ Number(day.date.slice(8)) }}</span>
        {{ formatWeekday(day.date) }}
      </time>
    </h3>
    <p v-if="day.by" class="by">{{ day.by }}</p>
    <div class="content">
      <ul v-if="day.stories.length" class="stories">
        <TimelineStory
          v-for="place in day.stories"
          :key="place.key"
          :place="place"
          :has-authors="day.hasAuthors"
        />
      </ul>
      <ul v-if="shown.length" ref="list" class="chips" aria-label="Explored">
        <li v-for="place in shown" :key="place.key" class="chip" tabindex="-1">
          <PlaceMark :pack="place.pack" :groups="place.groups" />
          <!-- Inherits the ID of the list from the address. -->
          <RouterLink v-if="hasPages(place.pack)" :to="placeOf(place.pack.id, place.subject)">{{
            place.subject.name
          }}</RouterLink>
          <button
            v-else
            type="button"
            :disabled="store.status !== 'ready'"
            :aria-label="`${place.subject.name}, change date`"
            @click="emit('changeDate', place, $event.currentTarget as HTMLElement)"
          >
            {{ place.subject.name }}
          </button>
        </li>
      </ul>
      <button v-if="hidden" type="button" class="quiet" @click="unfold">
        and {{ hidden }} more
      </button>
    </div>
  </li>
</template>

<style scoped>
ul {
  margin: 0;
  padding: 0;
  list-style: none;
}
.day {
  position: relative;
  display: grid;
  grid-template-columns: auto 1fr;
  align-items: baseline;
  column-gap: 12px;
  padding-bottom: 28px;
}
.dated {
  padding-inline-start: var(--indent);
}
.stop {
  position: absolute;
  top: 7px;
  inset-inline-start: calc(var(--rail) - 11px);
  width: 22px;
  height: 22px;
  border: 5px solid var(--track);
  border-radius: 50%;
  background: var(--bg);
}
h3 {
  margin: 0;
  color: var(--muted);
  font-size: 15px;
  font-weight: 400;
}
.number {
  margin-inline-end: 2px;
  color: var(--ink);
  font: 700 36px/1 var(--condensed);
}
.by {
  margin: 0;
  color: var(--muted);
  font-size: 14px;
  overflow-wrap: anywhere;
  text-wrap: balance;
}
.content {
  grid-column: 1 / -1;
  min-width: 0;
  margin-top: 10px;
}
/* With more room, dates are on the other side of the line. */
@media (min-width: 720px) {
  .dated {
    grid-template-columns: calc(var(--rail) - 26px) 1fr;
    grid-template-rows: auto 1fr;
    column-gap: calc(var(--indent) - var(--rail) + 26px);
    padding-inline-start: 0;
    text-align: end;
  }
  .dated .content {
    grid-area: 1 / 2 / span 2;
    margin-top: 0;
    text-align: start;
  }
}
.stories {
  display: grid;
  gap: 10px;
}
.stories + .chips {
  margin-top: 12px;
}
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 10px 8px;
}
.chip {
  position: relative;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 7px;
  max-width: 100%;
  min-height: 34px;
  padding: 4px 10px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: var(--card);
  font: 700 18px/1.1 var(--condensed);
  overflow-wrap: anywhere;
}
.chip :is(a, button) {
  min-width: 0;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  text-align: start;
  text-decoration: none;
  overflow-wrap: anywhere;
  scroll-margin-block: 80px 100px;
}
.chip button:enabled {
  cursor: pointer;
}
/* Large enough to tap, although it looks small. */
.chip :is(a, button)::after {
  position: absolute;
  inset: -6px -4px;
  content: '';
}
.quiet {
  margin-top: 6px;
}
</style>
