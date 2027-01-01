<script setup lang="ts">
import { computed } from 'vue'
import { changesByDay } from '@/changes'
import ChangeRow from '@/components/ChangeRow.vue'
import HistoryHeader from '@/components/HistoryHeader.vue'
import { formatDay } from '@/format'
import { hasPages } from '@/packs/subject'
import { useProgressStore } from '@/stores/progress'

defineProps<{ spaceId: string }>()
const store = useProgressStore()

const days = computed(() => changesByDay(store.enabledPacks, store.shared))
const hasNotes = computed(() => store.enabledPacks.some(hasPages))
</script>

<template>
  <HistoryHeader :space-id="spaceId" title="Recent changes" />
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
