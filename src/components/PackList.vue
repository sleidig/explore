<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, toRef, useTemplateRef, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useListFilter } from '@/composables/useListFilter'
import { useOutline } from '@/composables/useOutline'
import { groupsByItem } from '@/packs/filter'
import { hasOutline } from '@/packs/outline'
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
import PackOutline from './PackOutline.vue'

const props = defineProps<{
  pack: Pack
  showsMap: boolean
  /** ID of a region to go to. */
  region?: string | undefined
}>()
const store = useProgressStore()
const router = useRouter()

const badges = computed(() => groupsByItem(props.pack))
const packRef = toRef(() => props.pack)
const { filter, groups, items, mapItems, toggleGroup, clear } = useListFilter(packRef)
const { isOpen, toggle, reset, openAbout } = useOutline(packRef, () => filter.query)

const isEmpty = computed(() => !(props.showsMap ? mapItems : items).value.length)

// The map library is bigger than the rest of the app.
const PackMap = defineAsyncComponent({
  loader: () => import('./PackMap.vue'),
  loadingComponent: MapLoading,
  errorComponent: MapProblem,
})

// After filtering, show the first match instead of some place further down.
const list = useTemplateRef('list')
watch(filter, async () => {
  if (props.showsMap || props.region) return
  await nextTick()
  if (list.value && list.value.getBoundingClientRect().top < 0) list.value.scrollIntoView()
})

const loadedList = computed(() =>
  ['loading', 'slow', 'waiting'].includes(store.status) ? null : `${store.openId}/${props.pack.id}`,
)
const outline = useTemplateRef('outline')
watch(
  [loadedList, () => props.region],
  async ([loaded, region], [previous]) => {
    if (!loaded) return
    if (loaded !== previous) reset()
    if (!region) return
    if (props.pack.regions?.some(({ id }) => id === region)) {
      Object.assign(filter, { query: '', alphabetical: false })
      openAbout(region)
      const isShown = groups.value.some(({ sections }) =>
        sections.some((section) => section.region?.id === region),
      )
      if (!isShown) filter.hideExplored = false
      await nextTick()
      outline.value?.show(region)
    }
    // Or going back would lead there again, instead of to where someone was.
    await router.replace({ query: {} })
  },
  { immediate: true },
)
</script>

<template>
  <div class="wrap">
    <FocusSection v-if="!showsMap && hasPages(pack)" :pack="pack" />
    <GroupCards
      v-if="showsMap || !hasOutline(pack)"
      :pack="pack"
      :selected="filter.groupId"
      :compact="showsMap"
      @toggle="toggleGroup"
    />
  </div>

  <main ref="list" class="wrap" :class="{ 'with-map': showsMap }">
    <ListControls
      v-model:query="filter.query"
      v-model:hide-explored="filter.hideExplored"
      v-model:alphabetical="filter.alphabetical"
      :only-search="showsMap"
    />
    <template v-if="!showsMap">
      <PackOutline
        v-if="hasOutline(pack) && !filter.alphabetical"
        ref="outline"
        :pack="pack"
        :groups="groups"
        :is-open="isOpen"
        @toggle="toggle"
      />
      <ul v-else>
        <ItemRow
          v-for="item in items"
          :key="item.id"
          :item="item"
          :groups="badges.get(item.id)"
          :entry="store.entry(pack.id, item.id)"
          :disabled="store.status !== 'ready'"
          :pages-in="hasPages(pack) ? pack.id : undefined"
          @toggle="store.setDone(pack.id, item.id, $event)"
        />
      </ul>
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
main {
  /* Height of the controls, which stay at the top. 1px less, so that there is never a gap below. */
  --controls: calc(max(10px, env(safe-area-inset-top)) + 54px);
}
/* They need two lines. */
@media (max-width: 359px) {
  main {
    --controls: calc(max(10px, env(safe-area-inset-top)) + 106px);
  }
}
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
