<script setup lang="ts">
import {
  computed,
  nextTick,
  onActivated,
  onDeactivated,
  ref,
  toRef,
  useTemplateRef,
  watch,
} from 'vue'
import { RouterLink } from 'vue-router'
import { usePackMap } from '@/composables/usePackMap'
import { groupsByItem } from '@/packs/filter'
import { hasPages } from '@/packs/subject'
import type { Pack, PackItem } from '@/packs/types'
import { useProgressStore } from '@/stores/progress'
import MapLoading from './MapLoading.vue'
import MapPanel from './MapPanel.vue'
import MapProblem from './MapProblem.vue'

/** Needs a `key` per pack. */
const props = defineProps<{
  pack: Pack
  items: PackItem[]
  groupId: string | null
  query: string
}>()
const store = useProgressStore()

const isExplored = ({ id }: PackItem) => !!store.entry(props.pack.id, id)?.done
const toIds = (items: PackItem[]) => new Set(items.map((item) => item.id))

const { status, selectedId, showMatches, zoomIn, zoomOut, keepAbove } = usePackMap(
  useTemplateRef('container'),
  {
    pack: props.pack,
    groupId: toRef(props, 'groupId'),
    query: toRef(props, 'query'),
    active: computed(() => toIds(props.items)),
    explored: computed(() => toIds(props.pack.items.filter(isExplored))),
  },
)

const groups = computed(() => groupsByItem(props.pack))
const selected = computed(() => props.pack.items.find((item) => item.id === selectedId.value))

// What is teleported doesn't disappear by itself while the view is kept alive in the background.
const isShown = ref(true)
onActivated(() => (isShown.value = true))
onDeactivated(() => (isShown.value = false))

const panel = useTemplateRef('panel')
watch(selectedId, async () => {
  await nextTick()
  if (panel.value) keepAbove(panel.value.top())
})
</script>

<template>
  <div class="map" :aria-busy="status === 'loading'" @keydown.esc="selectedId = null">
    <RouterLink class="hint btn" :to="{ query: { view: 'all' } }">
      Tick places in the list: it works with keyboards and screen readers
    </RouterLink>
    <div ref="container" class="canvas"></div>
    <MapProblem v-if="status === 'failed'" class="message" />
    <MapLoading v-else-if="status === 'loading'" class="message" />
    <div v-else class="buttons" role="group" aria-label="Map section">
      <button type="button" aria-label="Zoom in" @click="zoomIn">+</button>
      <button type="button" aria-label="Zoom out" @click="zoomOut">−</button>
      <button
        type="button"
        :aria-label="groupId || query ? 'Show matches' : 'Show all'"
        @click="showMatches"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />
        </svg>
      </button>
    </div>
  </div>
  <!-- Shares its place with the toasts, so that they never cover each other. -->
  <Teleport to="#bottom-panel">
    <MapPanel
      v-if="selected && isShown"
      ref="panel"
      :item="selected"
      :groups="groups.get(selected.id)"
      :entry="store.entry(pack.id, selected.id)"
      :disabled="store.status !== 'ready'"
      :pages-in="hasPages(pack) ? pack.id : undefined"
      @toggle="store.setDone(pack.id, selected.id, $event)"
      @close="selectedId = null"
    />
  </Teleport>
</template>

<style scoped>
.map {
  position: relative;
  flex: 1 1 auto;
  /* A strip of the page always stays free, to scroll it by touch. */
  min-height: min(320px, 75svh);
  background: var(--map-ground);
}
.canvas {
  position: absolute;
  inset: 0;
}
.canvas :deep(canvas:focus-visible) {
  outline-offset: -3px;
}
.message {
  position: absolute;
  inset: 0;
}
.hint {
  position: absolute;
  z-index: 1;
  top: 8px;
  inset-inline: 8px 60px;
}
.hint:not(:focus) {
  clip-path: inset(50%);
  pointer-events: none;
}
.buttons {
  position: absolute;
  top: 8px;
  right: max(8px, env(safe-area-inset-right));
  display: grid;
  gap: 0;
  margin: 0;
  border: 2px solid var(--line);
  border-radius: 8px;
  background: var(--card);
}
.buttons button {
  display: grid;
  place-content: center;
  width: 44px;
  height: 44px;
  padding: 0;
  border: 0;
  background: none;
  font: 700 26px/1 var(--condensed);
  cursor: pointer;
}
.buttons button + button {
  border-top: 1px solid var(--line);
}
svg {
  width: 22px;
  fill: none;
  stroke: currentcolor;
  stroke-width: 2.5;
}
</style>
