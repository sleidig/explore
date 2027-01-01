<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import GroupBadge from '@/components/GroupBadge.vue'
import ItemRow from '@/components/ItemRow.vue'
import ListBackLink from '@/components/ListBackLink.vue'
import ProgressBar from '@/components/ProgressBar.vue'
import SignHeader from '@/components/SignHeader.vue'
import SubjectNotes from '@/components/SubjectNotes.vue'
import SyncStatus from '@/components/SyncStatus.vue'
import { formatDay } from '@/format'
import { findPack } from '@/packs'
import { groupItems } from '@/packs/filter'
import { findSubject, hasPages, isRegion, regionOf, wikiLinks } from '@/packs/subject'
import { useProgressStore } from '@/stores/progress'
import { useSpacesStore } from '@/stores/spaces'

/** The page of an item or region, with notes about it. Needs a `key` per subject. */
const props = defineProps<{ spaceId: string; packId: string; subject: string }>()
const store = useProgressStore()
const spaces = useSpacesStore()

/** The copy on this device is known before the list has loaded. */
const name = computed(() => store.name || spaces.find(props.spaceId)?.name)

const pack = computed(() => {
  const isEnabled = store.enabledPacks.some(({ id }) => id === props.packId)
  // Until the list is loaded, trust the address.
  const known = isEnabled || !store.enabledPacks.length ? findPack(props.packId) : undefined
  return known && hasPages(known) ? known : undefined
})
const subject = computed(() => pack.value && findSubject(pack.value, props.subject))

const isExplored = (id: string) => store.entry(props.packId, id)?.done ?? false
/** The items of a region. */
const items = computed(() => {
  if (!pack.value || !subject.value || !isRegion(subject.value)) return null
  const all = groupItems(pack.value, subject.value)
  return all.filter((item) => !item.retired || isExplored(item.id))
})
const count = computed(() => pack.value && items.value && store.count(pack.value, items.value))

const entry = computed(() => store.entry(props.packId, props.subject))
const focus = computed(() => store.focusOf(props.packId, props.subject))
const region = computed(() => pack.value && regionOf(pack.value, props.subject))
/** The groups with the item, or with everything in the region. */
const groups = computed(() => {
  const ids = items.value?.map(({ id }) => id) ?? [props.subject]
  return pack.value?.groups?.filter((group) => ids.every((id) => group.items.includes(id))) ?? []
})
</script>

<template>
  <SignHeader>
    <ListBackLink :name="name" />
    <h1 class="title">{{ subject?.name ?? 'Nothing here' }}</h1>
    <div v-if="subject" class="place">
      <RouterLink v-if="region" :to="{ params: { subject: region.id } }">{{
        region.name
      }}</RouterLink>
      <GroupBadge v-for="group in groups" :key="group.id" :group="group" />
      <span v-if="count">{{ count.done }} of {{ count.total }} explored</span>
    </div>
    <ProgressBar
      v-if="count"
      :value="count.done"
      :max="count.total"
      :aria-label="`${subject?.name} explored`"
    />
    <p class="status"><SyncStatus /></p>
  </SignHeader>
  <main class="wrap page">
    <p v-if="!pack || !subject">
      This list has no page at this address. Maybe there is an update for the app.
    </p>
    <template v-else>
      <label v-if="!items" class="tick">
        <input
          type="checkbox"
          :checked="entry?.done ?? false"
          :disabled="store.status !== 'ready'"
          @change="store.setDone(pack.id, subject.id, ($event.target as HTMLInputElement).checked)"
        />
        <span>
          <strong>Explored</strong>
          <small v-if="entry?.done">
            {{ formatDay(entry.date) }}{{ entry.by && ` by ${entry.by}` }}
          </small>
          <small v-else>Not yet</small>
        </span>
      </label>
      <div class="focus">
        <p v-if="focus?.on">
          <strong>Exploring now</strong>
          <small>Since {{ formatDay(focus.date) }}{{ focus.by && ` by ${focus.by}` }}</small>
        </p>
        <button
          type="button"
          class="btn"
          :disabled="store.status !== 'ready'"
          @click="store.setFocus(pack.id, subject.id, !focus?.on)"
        >
          {{ focus?.on ? 'Stop exploring' : 'Start exploring' }}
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
      <SubjectNotes :space-id="spaceId" :pack="pack" :subject="subject" />
      <section v-if="items" aria-labelledby="region-items">
        <h2 id="region-items">In this region</h2>
        <ul>
          <ItemRow
            v-for="item in items"
            :key="item.id"
            :item="item"
            :groups="undefined"
            :entry="store.entry(pack.id, item.id)"
            :disabled="store.status !== 'ready'"
            :pages-in="pack.id"
            @toggle="store.setDone(pack.id, item.id, $event)"
          />
        </ul>
      </section>
    </template>
  </main>
</template>

<style scoped>
.title {
  overflow-wrap: anywhere;
}
.place {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0 12px;
}
.place a {
  display: flex;
  align-items: center;
  min-height: 44px;
  color: inherit;
}
.place .badge {
  margin-block: 8px;
}
.status {
  margin: 4px 0;
  font-size: 13px;
}
.tick {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 52px;
  cursor: pointer;
}
.tick input {
  flex: none;
  width: 28px;
  height: 28px;
  margin: 0;
  accent-color: #2a8a3e;
}
.focus {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-block: 8px 16px;
}
.focus p {
  margin: 0;
  padding-inline-start: 12px;
  border-inline-start: 6px solid var(--accent);
}
.focus .btn {
  flex: none;
}
.focus strong,
.tick strong {
  display: block;
  font: 700 21px/1.1 var(--condensed);
}
small {
  overflow-wrap: anywhere;
  color: var(--muted);
  font-size: 13px;
}
section {
  margin-top: 32px;
}
h2 {
  margin: 0 0 4px;
  font: 700 26px/1.1 var(--condensed);
}
ul {
  margin: 0;
  padding: 0;
  list-style: none;
}
</style>
