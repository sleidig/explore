<script setup lang="ts">
import { computed } from 'vue'
import { changesByDay } from '@/changes'
import ChangeRow from '@/components/ChangeRow.vue'
import ListBackLink from '@/components/ListBackLink.vue'
import SignHeader from '@/components/SignHeader.vue'
import SyncStatus from '@/components/SyncStatus.vue'
import { formatDay } from '@/format'
import { hasPages } from '@/packs/subject'
import { useProgressStore } from '@/stores/progress'
import { useSpacesStore } from '@/stores/spaces'

const props = defineProps<{ spaceId: string }>()
const store = useProgressStore()
const spaces = useSpacesStore()

/** The copy on this device is known before the list has loaded. */
const name = computed(() => store.name || spaces.find(props.spaceId)?.name)
const days = computed(() => changesByDay(store.enabledPacks, store.shared))
const hasNotes = computed(() => store.enabledPacks.some(hasPages))
</script>

<template>
  <SignHeader>
    <ListBackLink :name="name" />
    <h1 class="title">Recent changes</h1>
    <p><SyncStatus /></p>
  </SignHeader>
  <main class="wrap page">
    <p v-if="!days.length && store.status === 'ready'">
      Nothing has been ticked yet. Changes by you and others will show up here.
    </p>
    <template v-else-if="days.length">
      <p v-if="hasNotes" class="muted">
        Only the latest changes are kept: one tick per place, and one edit per note.
      </p>
      <p v-else class="muted">Only the latest change of each place is kept.</p>
      <section v-for="{ date, changes } in days" :key="date ?? ''">
        <h2>{{ date ? formatDay(date) : 'Date unclear' }}</h2>
        <p v-if="!date" class="muted">The clock of that device was probably wrong.</p>
        <ul>
          <ChangeRow
            v-for="change in changes"
            :key="change.key"
            :change="change"
            :show-time="date !== null"
          />
        </ul>
      </section>
    </template>
  </main>
</template>

<style scoped>
header p {
  margin: 8px 0 0;
  font-size: 13px;
}
main > .muted {
  margin: 0;
}
h2 {
  margin: 20px 0 4px;
  font: 700 26px/1.1 var(--condensed);
}
h2 + .muted {
  margin: 0;
}
ul {
  margin: 0;
  padding: 0;
  list-style: none;
}
</style>
