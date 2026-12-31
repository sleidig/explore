<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { findPack, packs } from '@/packs'
import { useProgressStore, type Status } from '@/stores/progress'

const props = defineProps<{ packId: string }>()
const store = useProgressStore()

const pack = computed(() => findPack(props.packId)!)
const count = computed(() => store.count(pack.value))

const statusText: Record<Status, string> = {
  loading: 'Loading…',
  ready: 'Saved on this device only',
  'needs-update': 'This list was saved by a newer version. Please update the app.',
  'storage-error': 'This browser blocks storage, so nothing can be saved.',
}

const rows = computed(() =>
  pack.value.items
    .map((item) => ({ item, entry: store.entry(props.packId, item.id) }))
    .filter(({ item, entry }) => !item.retired || entry?.done)
    .sort((a, b) => a.item.name.localeCompare(b.item.name, 'de')),
)

function formatDate(date: string): string {
  return new Date(`${date}T00:00`).toLocaleDateString(undefined, { dateStyle: 'medium' })
}

function onToggle(itemId: string, event: Event) {
  store.setDone(props.packId, itemId, (event.target as HTMLInputElement).checked)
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
      <progress :value="count.done" :max="count.total" :aria-label="`${pack.title} explored`" />
      <p>{{ statusText[store.status] }}</p>
    </div>
  </header>

  <main class="wrap">
    <ul>
      <li v-for="{ item, entry } in rows" :key="item.id">
        <label :class="{ done: entry?.done }">
          <input
            type="checkbox"
            :checked="entry?.done ?? false"
            :disabled="store.status !== 'ready'"
            @change="onToggle(item.id, $event)"
          />
          <span>
            <span class="name">{{ item.name }}</span>
            <small v-if="entry?.done">Explored {{ formatDate(entry.date) }}</small>
          </span>
        </label>
      </li>
    </ul>
  </main>
</template>

<style scoped>
header {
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
  font-weight: 700;
  text-decoration: none;
}
nav a[aria-current='page'] {
  border-color: #fff;
  background: #fff;
  color: var(--sign);
}
h1 {
  margin: 16px 0 8px;
  font-size: 18px;
  font-weight: 400;
}
h1 b {
  color: var(--accent);
  font-size: 48px;
  line-height: 1;
}
progress {
  display: block;
  width: 100%;
  height: 14px;
  accent-color: var(--accent);
}
header p {
  margin: 8px 0 0;
  font-size: 13px;
}
ul {
  margin: 0;
  padding: 0;
  list-style: none;
}
label {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 52px;
  padding: 8px 4px;
  border-bottom: 1px solid var(--line);
  cursor: pointer;
}
input {
  flex: none;
  width: 24px;
  height: 24px;
  accent-color: #2a8a3e;
}
.name {
  font-size: 18px;
  font-weight: 600;
}
.done .name {
  color: var(--muted);
  text-decoration: line-through;
}
small {
  display: block;
  color: var(--muted);
}
</style>
