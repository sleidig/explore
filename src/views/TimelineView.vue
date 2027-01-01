<script setup lang="ts">
import { computed, nextTick, onDeactivated, shallowRef, useTemplateRef } from 'vue'
import { RouterLink } from 'vue-router'
import DateDialog from '@/components/DateDialog.vue'
import HistoryHeader from '@/components/HistoryHeader.vue'
import TimelineDay from '@/components/TimelineDay.vue'
import { formatDay, formatFullMonth } from '@/format'
import { useProgressStore } from '@/stores/progress'
import { startOf, summaryOf, timelineOf, type TimelinePlace } from '@/timeline'

defineProps<{ spaceId: string }>()
const store = useProgressStore()

const months = computed(() => timelineOf(store.enabledPacks, store.shared))
const dated = computed(() => months.value.filter(({ month }) => month))
const unclear = computed(() => months.value.find(({ month }) => !month))
const start = computed(() => startOf(store.created, months.value))

/** The place whose date is being changed. */
const changing = shallowRef<TimelinePlace | null>(null)
// A dialog can't be modal any more after it was kept behind another page.
onDeactivated(() => (changing.value = null))

const main = useTemplateRef('main')
const controls = () => [...(main.value?.querySelectorAll<HTMLElement>('a, button') ?? [])]
/** What is next to this place, as the place itself may move to another day. */
let neighbours: HTMLElement[] = []

function open(place: TimelinePlace, button: HTMLElement) {
  const all = controls()
  const index = all.indexOf(button)
  neighbours = [all[index + 1], all[index - 1]].filter((element) => element !== undefined)
  changing.value = place
}

/** Stays at the same position on the page, also with the focus. */
async function close() {
  const topOf = (element: HTMLElement) => element.getBoundingClientRect().top
  const tops = new Map(neighbours.map((element) => [element, topOf(element)]))
  changing.value = null
  await nextTick()
  const neighbour = neighbours.find((element) => element.isConnected)
  if (neighbour) window.scrollBy(0, topOf(neighbour) - (tops.get(neighbour) ?? 0))
  if (document.activeElement === document.body) {
    const next = neighbour ?? controls()[0]
    next?.focus({ preventScroll: true })
  }
}
</script>

<template>
  <HistoryHeader :space-id="spaceId" title="Timeline" />
  <main ref="main" class="wrap page">
    <template v-if="!months.length && store.status === 'ready'">
      <p>Your story starts with the first place you tick.</p>
      <RouterLink class="btn" :to="{ name: 'list' }">Go to the list</RouterLink>
    </template>
    <div v-if="dated.length" class="line" :class="{ open: !start }">
      <section v-for="month in dated" :key="month.month ?? ''">
        <div class="sign">
          <h2>
            <time :datetime="month.month ?? undefined">{{
              formatFullMonth(month.month ?? '')
            }}</time>
          </h2>
          <p>{{ summaryOf(month) }}</p>
        </div>
        <ol>
          <TimelineDay
            v-for="day in month.days"
            :key="day.date ?? ''"
            :day="day"
            @change-date="open"
          />
        </ol>
      </section>
      <p v-if="start" class="start">
        List started on <time :datetime="start">{{ formatDay(start) }}</time>
      </p>
    </div>
    <section v-if="unclear" class="unclear">
      <div class="sign">
        <h2>Date unclear</h2>
        <p>{{ summaryOf(unclear) }}</p>
      </div>
      <p class="muted">The clock of that device was probably wrong.</p>
      <ol>
        <TimelineDay
          v-for="day in unclear.days"
          :key="day.date ?? ''"
          :day="day"
          @change-date="open"
        />
      </ol>
    </section>
  </main>
  <DateDialog v-if="changing" :pack-id="changing.pack.id" :item="changing.subject" @close="close" />
</template>

<style scoped>
main {
  /* Where the middle of the line is, and where the text next to it starts. */
  --rail: 13px;
  --indent: 40px;
  --track: light-dark(var(--sign), #6f9fd8);
}
/* Behind the status bar of phones with a notch: in the colour of the header and of the signs below. */
main::before {
  position: fixed;
  z-index: 1;
  inset: 0 0 auto;
  height: env(safe-area-inset-top);
  background: var(--sign);
  content: '';
}
.line {
  position: relative;
}
.line::before {
  position: absolute;
  inset-block: 0 12px;
  inset-inline-start: calc(var(--rail) - 3px);
  width: 6px;
  background: var(--track);
  content: '';
}
/* Nobody knows where it begins. */
.line.open::before {
  bottom: 0;
  mask: linear-gradient(#000 calc(100% - 60px), transparent);
}
.start {
  position: relative;
  margin: 0;
  padding-inline-start: var(--indent);
  color: var(--muted);
  font-size: 14px;
  line-height: 24px;
}
/* Where the line ends. */
.start::before {
  position: absolute;
  top: 9px;
  inset-inline-start: calc(var(--rail) - 12px);
  width: 24px;
  height: 6px;
  background: var(--track);
  content: '';
}
ol {
  margin: 0;
  padding: 18px 0 0;
  list-style: none;
}
.unclear {
  margin-top: 32px;
}
@media (min-width: 720px) {
  main {
    --rail: 170px;
    --indent: 206px;
  }
}
.sign {
  position: sticky;
  z-index: 1;
  top: env(safe-area-inset-top);
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 0 12px;
  padding: 9px 14px;
  border-radius: 4px;
  background: var(--sign);
  color: #fff;
}
.sign * {
  margin: 0;
}
h2 {
  font: 700 24px/1.1 var(--condensed);
}
.sign p {
  font-size: 14px;
  line-height: 1.2;
}
.unclear .sign {
  background: var(--card);
  color: var(--ink);
}
.unclear .muted {
  margin: 10px 0 0;
}
.unclear ol {
  padding-top: 10px;
}
</style>
