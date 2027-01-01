<script setup lang="ts">
import { computed, ref } from 'vue'
import { RouterLink } from 'vue-router'
import AboutSubject from '@/components/AboutSubject.vue'
import DateDialog from '@/components/DateDialog.vue'
import GroupBadge from '@/components/GroupBadge.vue'
import ListBackLink from '@/components/ListBackLink.vue'
import SignHeader from '@/components/SignHeader.vue'
import SyncStatus from '@/components/SyncStatus.vue'
import { formatDay } from '@/format'
import { findPack } from '@/packs'
import { groupsByItem } from '@/packs/filter'
import { hasPages, placeOf, regionOf } from '@/packs/subject'
import { useProgressStore } from '@/stores/progress'
import { useSpacesStore } from '@/stores/spaces'

/** The page of an item, with notes about it. Needs a `key` per subject. */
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
const subject = computed(() => pack.value?.items.find(({ id }) => id === props.subject))
const region = computed(() => pack.value && regionOf(pack.value, props.subject))
const groups = computed(() => pack.value && groupsByItem(pack.value).get(props.subject))
const entry = computed(() => store.entry(props.packId, props.subject))
const isChangingDate = ref(false)
</script>

<template>
  <SignHeader>
    <ListBackLink :name="name" />
    <h1 class="title">{{ subject?.name ?? 'Nothing here' }}</h1>
    <div v-if="subject" class="place">
      <RouterLink v-if="region" :to="placeOf(packId, region)">{{ region.name }}</RouterLink>
      <GroupBadge v-for="group in groups" :key="group.id" :group="group" />
    </div>
    <p class="status"><SyncStatus /></p>
  </SignHeader>
  <main class="wrap page">
    <p v-if="!pack || !subject">
      This list has no page at this address. Maybe there is an update for the app.
    </p>
    <template v-else>
      <div class="explored">
        <label class="tick">
          <input
            type="checkbox"
            :checked="entry?.done ?? false"
            :disabled="store.status !== 'ready'"
            @change="
              store.setDone(pack.id, subject.id, ($event.target as HTMLInputElement).checked)
            "
          />
          <span>
            <strong>Explored</strong>
            <small v-if="entry?.done">
              {{ formatDay(entry.date) }}{{ entry.by && ` by ${entry.by}` }}
            </small>
            <small v-else>Not yet</small>
          </span>
        </label>
        <button
          v-if="entry?.done && store.status === 'ready'"
          type="button"
          class="quiet"
          @click="isChangingDate = true"
        >
          Change date
        </button>
      </div>
      <DateDialog
        v-if="isChangingDate"
        :pack-id="pack.id"
        :item="subject"
        @close="isChangingDate = false"
      />
      <AboutSubject :space-id="spaceId" :pack="pack" :subject="subject" heading="h2" />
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
.explored {
  display: flex;
  align-items: center;
  gap: 16px;
}
/* As small as the date itself. */
.explored .quiet {
  font-size: 13px;
}
.tick {
  flex: 1 1 auto;
  min-width: 0;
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
.tick strong {
  display: block;
  font: 700 21px/1.1 var(--condensed);
}
small {
  overflow-wrap: anywhere;
  color: var(--muted);
  font-size: 13px;
}
</style>
