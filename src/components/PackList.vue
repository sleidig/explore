<script setup lang="ts">
import { computed, nextTick, toRef, useTemplateRef, watch } from 'vue'
import { useListFilter } from '@/composables/useListFilter'
import { groupsByItem } from '@/packs/filter'
import type { Pack } from '@/packs/types'
import { useProgressStore } from '@/stores/progress'
import GroupCards from './GroupCards.vue'
import ItemRow from './ItemRow.vue'
import ListControls from './ListControls.vue'
import PackNotes from './PackNotes.vue'

const props = defineProps<{ pack: Pack }>()
const store = useProgressStore()

const groups = computed(() => groupsByItem(props.pack))
const { filter, items, toggleGroup, clear } = useListFilter(toRef(() => props.pack))

// After filtering, show the first match instead of some place further down.
const list = useTemplateRef('list')
watch(filter, async () => {
  await nextTick()
  if (list.value && list.value.getBoundingClientRect().top < 0) list.value.scrollIntoView()
})
</script>

<template>
  <div class="wrap">
    <GroupCards :pack="pack" :selected="filter.groupId" @toggle="toggleGroup" />
  </div>

  <main ref="list" class="wrap">
    <ListControls
      v-model:query="filter.query"
      v-model:hide-explored="filter.hideExplored"
      v-model:alphabetical="filter.alphabetical"
    />
    <ul>
      <ItemRow
        v-for="item in items"
        :key="item.id"
        :item="item"
        :groups="groups.get(item.id)"
        :entry="store.entry(pack.id, item.id)"
        :disabled="store.status !== 'ready'"
        @toggle="store.setDone(pack.id, item.id, $event)"
      />
    </ul>
    <div role="status">
      <div v-if="!items.length" class="empty">
        <p>
          {{
            filter.query.trim() ? 'Nothing matches your search.' : 'Everything here is explored.'
          }}
        </p>
        <button type="button" class="btn" @click="clear">Show everything</button>
      </div>
    </div>
    <PackNotes :pack="pack" />
  </main>
</template>

<style scoped>
ul {
  margin: 0;
  padding: 0;
  list-style: none;
}
.empty {
  padding-block: 30px;
  color: var(--muted);
  text-align: center;
}
</style>
