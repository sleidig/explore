<script setup lang="ts">
import { computed, nextTick, useTemplateRef, watch } from 'vue'
import GroupCards from '@/components/GroupCards.vue'
import ItemRow from '@/components/ItemRow.vue'
import ListControls from '@/components/ListControls.vue'
import ListHeader from '@/components/ListHeader.vue'
import PackNotes from '@/components/PackNotes.vue'
import { useListFilter } from '@/composables/useListFilter'
import { findPack } from '@/packs'
import { groupsByItem } from '@/packs/filter'
import { useProgressStore } from '@/stores/progress'

const props = defineProps<{ packId: string }>()
const store = useProgressStore()

const pack = computed(() => findPack(props.packId)!)
const groups = computed(() => groupsByItem(pack.value))
const { filter, items, toggleGroup, clear } = useListFilter(pack)

// After filtering, show the first match instead of some place further down.
const list = useTemplateRef('list')
watch(filter, async () => {
  await nextTick()
  if (list.value && list.value.getBoundingClientRect().top < 0) list.value.scrollIntoView()
})
</script>

<template>
  <ListHeader :pack="pack" />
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
        :entry="store.entry(packId, item.id)"
        :disabled="store.status !== 'ready'"
        @toggle="store.setDone(packId, item.id, $event)"
      />
    </ul>
    <div role="status">
      <div v-if="!items.length" class="empty">
        <p>
          {{
            filter.query.trim() ? 'Nothing matches your search.' : 'Everything here is explored.'
          }}
        </p>
        <button type="button" @click="clear">Show everything</button>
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
.empty button {
  min-height: 44px;
  padding: 8px 18px;
  border: 2px solid var(--line);
  border-radius: 22px;
  background: var(--card);
  color: var(--ink);
  cursor: pointer;
}
</style>
