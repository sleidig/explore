<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { packs } from '@/packs'
import type { Pack } from '@/packs/types'
import { useProgressStore, type Status } from '@/stores/progress'
import ProgressBar from './ProgressBar.vue'

const props = defineProps<{ pack: Pack }>()
const store = useProgressStore()

const count = computed(() => store.count(props.pack))

const statusText: Record<Status, string> = {
  loading: 'Loading…',
  slow: 'Still loading. If this takes longer, close other tabs with this app and reopen it.',
  ready: 'Saved on this device only',
  'needs-update': 'This list was saved by a newer version. Please update the app.',
  'storage-error': 'This browser blocks storage, so nothing can be saved.',
  'load-error': 'Something went wrong while loading your list. Please reopen the app.',
  'save-error': 'The last change could not be saved. Please reopen the app.',
}
</script>

<template>
  <header>
    <div class="wrap">
      <nav aria-label="Lists">
        <RouterLink v-for="p in packs" :key="p.id" :to="{ name: 'list', params: { packId: p.id } }">
          {{ p.title }}
        </RouterLink>
      </nav>
      <h1>
        <b>{{ count.done }}</b> of {{ count.total }} explored
      </h1>
      <ProgressBar :value="count.done" :max="count.total" :aria-label="`${pack.title} explored`" />
      <p>
        <template v-if="store.enabledPacks.length > 1">
          {{ store.overall.done }} of {{ store.overall.total }} overall ·
        </template>
        {{ statusText[store.status] }}
      </p>
    </div>
  </header>
</template>

<style scoped>
header {
  --focus: var(--accent);
  --bar: var(--accent);
  --track: rgb(255 255 255 / 15%);
  padding-block: calc(16px + env(safe-area-inset-top)) 16px;
  background: var(--sign);
  color: #fff;
}
nav {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
nav a {
  display: flex;
  align-items: center;
  min-height: 44px;
  padding: 8px 18px;
  border: 2px solid rgb(255 255 255 / 35%);
  border-radius: 22px;
  color: #fff;
  font: 700 19px/1 var(--condensed);
  text-decoration: none;
}
nav a[aria-current='page'] {
  border-color: #fff;
  background: #fff;
  color: var(--sign);
}
h1 {
  margin: 18px 0 10px;
  font-size: 18px;
  font-weight: 400;
}
h1 b {
  margin-inline-end: 4px;
  color: var(--accent);
  font: 700 clamp(44px, 11vw, 72px) / 1 var(--condensed);
}
p {
  margin: 8px 0 0;
  font-size: 13px;
}
</style>
