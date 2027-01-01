<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, toRef, useTemplateRef, watch } from 'vue'
import { useListFilter } from '@/composables/useListFilter'
import { groupsByItem } from '@/packs/filter'
import { hasPages } from '@/packs/subject'
import type { Pack } from '@/packs/types'
import { useProgressStore } from '@/stores/progress'
import FocusSection from './FocusSection.vue'
import GroupCards from './GroupCards.vue'
import ItemRow from './ItemRow.vue'
import ListControls from './ListControls.vue'
import MapLoading from './MapLoading.vue'
import MapProblem from './MapProblem.vue'
import PackCredit from './PackCredit.vue'
import PackNotes from './PackNotes.vue'
import RegionRow from './RegionRow.vue'

const props = defineProps<{ pack: Pack; showsMap: boolean }>()
const store = useProgressStore()

const groups = computed(() => groupsByItem(props.pack))
const { filter, sections, mapItems, toggleGroup, clear } = useListFilter(toRef(() => props.pack))

const isEmpty = computed(() =>
  props.showsMap
    ? !mapItems.value.length
    : !sections.value.some(({ region, items }) => region || items.length),
)

// The map library is bigger than the rest of the app.
const PackMap = defineAsyncComponent({
  loader: () => import('./PackMap.vue'),
  loadingComponent: MapLoading,
  errorComponent: MapProblem,
})

// After filtering, show the first match instead of some place further down.
const list = useTemplateRef('list')
watch(filter, async () => {
  if (props.showsMap) return
  await nextTick()
  if (list.value && list.value.getBoundingClientRect().top < 0) list.value.scrollIntoView()
})
</script>

<template>
  <div class="wrap">
    <FocusSection v-if="!showsMap && hasPages(pack)" :pack="pack" />
    <GroupCards :pack="pack" :selected="filter.groupId" :compact="showsMap" @toggle="toggleGroup" />
  </div>

  <main ref="list" class="wrap" :class="{ 'with-map': showsMap }">
    <ListControls
      v-model:query="filter.query"
      v-model:hide-explored="filter.hideExplored"
      v-model:alphabetical="filter.alphabetical"
      :only-search="showsMap"
    />
    <template v-if="!showsMap">
      <template v-for="{ region, items } in sections" :key="region?.id ?? ''">
        <RegionRow v-if="region" :pack="pack" :region="region" />
        <ul v-if="items.length">
          <ItemRow
            v-for="item in items"
            :key="item.id"
            :item="item"
            :groups="groups.get(item.id)"
            :entry="store.entry(pack.id, item.id)"
            :disabled="store.status !== 'ready'"
            :pages-in="hasPages(pack) ? pack.id : undefined"
            @toggle="store.setDone(pack.id, item.id, $event)"
          />
        </ul>
      </template>
    </template>
    <div role="status">
      <div v-if="isEmpty" class="empty">
        <p>
          {{
            filter.query.trim() ? 'Nothing matches your search.' : 'Everything here is explored.'
          }}
        </p>
        <button type="button" class="btn" @click="clear">Show everything</button>
      </div>
    </div>
    <template v-if="showsMap">
      <PackMap
        :key="pack.id"
        :pack="pack"
        :items="mapItems"
        :group-id="filter.groupId"
        :query="filter.query"
      />
      <PackCredit v-if="pack.attribution" class="credit" :text="pack.attribution" />
    </template>
    <PackNotes v-else :pack="pack" />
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
.with-map {
  display: flex;
  flex: 1;
  flex-direction: column;
  padding-inline: 0;
}
.with-map > .controls,
.credit {
  padding-inline: max(16px, env(safe-area-inset-left)) max(16px, env(safe-area-inset-right));
}
.with-map .empty {
  padding-block: 10px;
}
.credit {
  margin: 4px 0;
}
</style>
