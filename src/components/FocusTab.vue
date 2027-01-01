<script setup lang="ts">
import {
  computed,
  nextTick,
  onActivated,
  onDeactivated,
  reactive,
  useTemplateRef,
  watch,
} from 'vue'
import { RouterLink } from 'vue-router'
import { readDrafts } from '@/drafts'
import { focusGroups } from '@/focus'
import { queryFor } from '@/listViews'
import type { Pack } from '@/packs/types'
import { useProgressStore } from '@/stores/progress'
import { progressKey, type FocusEntry } from '@/sync/space'
import FocusSubject from './FocusSubject.vue'

/** With more in focus, the others are folded at first, so that the page stays short. */
const OPEN_AT_FIRST = 3

/** What is in focus now, with the notes about it. Needs a loaded list, and a `key` per list and pack. */
const props = defineProps<{ spaceId: string; pack: Pack }>()
const store = useProgressStore()
const keyOf = (id: string) => progressKey(props.pack.id, id)

/**
 * What was in focus since coming here. If someone else ends a focus, it stays until leaving: nothing may
 * disappear while someone reads or writes about it.
 */
const seen = reactive(new Map<string, FocusEntry>())
const focus = computed(
  () =>
    new Map(
      [...store.focus].map(([key, entry]) => [key, entry.on ? entry : (seen.get(key) ?? entry)]),
    ),
)
const subjects = computed(() =>
  focusGroups(props.pack, focus.value).flatMap(({ region, items }) => [
    ...(region ? [{ subject: region, inRegion: false }] : []),
    ...items.map((subject) => ({ subject, inRegion: !!region })),
  ]),
)

const unfolded = reactive(new Set<string>())
const known = new Set<string>()
let isShown = false

function update() {
  if (!isShown) return
  for (const [key, entry] of store.focus) if (entry.on) seen.set(key, entry)
  addNew(false)
}

/** What others add while someone is here stays folded, so that it doesn't push everything down. */
function addNew(isArriving: boolean) {
  const all = subjects.value
  all.forEach(({ subject: { id } }, index) => {
    if (known.has(id)) return
    known.add(id)
    const isFirst = isArriving ? index < OPEN_AT_FIRST : all.length === 1
    if (isFirst || readDrafts(props.spaceId, keyOf(id)).size) unfolded.add(id)
  })
}

watch(() => store.focus, update)
onActivated(() => {
  isShown = true
  addNew(true)
  update()
})
onDeactivated(() => {
  isShown = false
  seen.clear()
})

function toggle(id: string) {
  if (!unfolded.delete(id)) unfolded.add(id)
}

const root = useTemplateRef('root')

async function setFocus(id: string, on: boolean) {
  const index = subjects.value.findIndex(({ subject }) => subject.id === id)
  if (!on) seen.delete(keyOf(id))
  store.setFocus(props.pack.id, id, on)
  if (on) return
  await nextTick()
  // What was tapped is gone then.
  const left = [...(root.value?.querySelectorAll<HTMLElement>('[data-subject]') ?? [])]
  const next = left[index] ?? left.at(-1)
  const target = next?.querySelector('button') ?? root.value?.querySelector('a')
  target?.focus({ preventScroll: true })
}
</script>

<template>
  <main ref="root" class="wrap page">
    <FocusSubject
      v-for="{ subject, inRegion } in subjects"
      :key="subject.id"
      :space-id="spaceId"
      :pack="pack"
      :subject="subject"
      :in-region="inRegion"
      :open="unfolded.has(subject.id)"
      data-subject
      @toggle="toggle(subject.id)"
      @set-focus="setFocus(subject.id, $event)"
    />
    <div v-if="!subjects.length" class="empty">
      <h2>Nothing is in focus</h2>
      <p>
        What do you want to explore in the next days or weeks? Set it as your current focus, and it
        shows up here with its notes.
      </p>
      <p>
        To do so, open a place or a region under “All” and tap “Set as current focus”. You can set
        several.
      </p>
      <RouterLink class="btn primary" :to="{ query: queryFor(pack, 'all') }"
        >Choose in “All”</RouterLink
      >
      <p class="muted">Ending a focus keeps all notes. They stay with the place or region.</p>
    </div>
  </main>
</template>

<style scoped>
.empty {
  max-width: 540px;
}
h2 {
  margin: 8px 0;
  font: 700 26px/1.1 var(--condensed);
}
</style>
