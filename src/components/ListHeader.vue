<script setup lang="ts">
import { computed, useTemplateRef } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { useSelectedInView } from '@/composables/useSelectedInView'
import { queryFor, viewNames, viewsOf, type View } from '@/listViews'
import { hasPages } from '@/packs/subject'
import type { Pack } from '@/packs/types'
import { useProgressStore } from '@/stores/progress'
import { useSpacesStore } from '@/stores/spaces'
import OverviewLink from './OverviewLink.vue'
import ProgressBar from './ProgressBar.vue'
import SignHeader from './SignHeader.vue'
import SyncStatus from './SyncStatus.vue'

const props = defineProps<{
  pack: Pack | undefined
  /** Undefined until it is decided. */
  view: View | undefined
}>()
const route = useRoute()
const store = useProgressStore()
const spaces = useSpacesStore()

const showsMap = computed(() => props.view === 'map')
useSelectedInView(useTemplateRef('packTabs'), '[aria-current]', () => [
  props.pack,
  showsMap.value,
  // After a reload, the address tells the pack before the tabs are there.
  store.enabledPacks,
])

const views = computed(() => (props.pack ? viewsOf(props.pack) : []))
const nameOf = (view: View) => (view === 'all' && !hasPages(props.pack!) ? 'List' : viewNames[view])

const count = computed(() => props.pack && store.count(props.pack))
const space = computed(() => spaces.find(store.openId ?? ''))
/** The copy on this device is known before the list has loaded or arrived. */
const name = computed(() => store.name || space.value?.name)
/** Its status can be longer, and gets an own line. */
const isShared = computed(() => space.value?.live !== undefined)
</script>

<template>
  <SignHeader :class="{ compact: showsMap }">
    <div class="top">
      <OverviewLink />
      <span class="list-name">{{ name }}</span>
    </div>
    <nav
      v-if="store.status !== 'waiting'"
      ref="packTabs"
      class="packs"
      aria-label="Parts of this list"
    >
      <RouterLink
        v-for="p in store.enabledPacks"
        :key="p.id"
        :to="{ params: { packId: p.id }, query: route.query }"
      >
        {{ p.title }}
      </RouterLink>
    </nav>
    <template v-if="pack && count">
      <div class="count">
        <h1>
          <b>{{ count.done }}</b> of {{ count.total }} explored
        </h1>
        <nav
          v-if="views.length > 1"
          class="views"
          :class="{ three: views.length > 2 }"
          aria-label="View"
        >
          <RouterLink
            v-for="v in views"
            :key="v"
            :to="{ query: queryFor(pack, v) }"
            :aria-current="v === view ? 'true' : undefined"
          >
            {{ nameOf(v) }}
          </RouterLink>
        </nav>
      </div>
      <ProgressBar :value="count.done" :max="count.total" :aria-label="`${pack.title} explored`" />
    </template>
    <div class="bottom">
      <p :class="{ shared: isShared }">
        <span v-if="store.enabledPacks.length > 1">
          {{ store.overall.done }} of {{ store.overall.total }} overall
        </span>
        <SyncStatus />
      </p>
      <!-- Inherits the ID of the list from the address. -->
      <RouterLink v-if="store.status !== 'waiting'" :to="{ name: 'changes' }">
        Recent changes
      </RouterLink>
    </div>
  </SignHeader>
</template>

<style scoped>
.top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  /* The link has a large tap area already. */
  margin-block: -8px 4px;
}
.list-name {
  overflow: hidden;
  font: 700 19px/1.2 var(--condensed);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.packs {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  /* Avoids a jump when the packs appear. */
  min-height: 44px;
}
nav a {
  display: flex;
  flex: none;
  align-items: center;
  min-height: 44px;
  padding: 8px 18px;
  border: 2px solid rgb(255 255 255 / 35%);
  border-radius: 22px;
  color: #fff;
  font: 700 19px/1 var(--condensed);
  text-decoration: none;
}
nav a[aria-current] {
  border-color: #fff;
  background: #fff;
  color: var(--sign);
}
.views {
  display: flex;
}
.views a {
  padding-inline: 16px;
}
.three a {
  padding-inline: 12px;
}
.views a:not(:last-child) {
  border-inline-end: 0;
  border-start-end-radius: 0;
  border-end-end-radius: 0;
}
.views a:not(:first-child) {
  border-start-start-radius: 0;
  border-end-start-radius: 0;
}
.count {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 4px 12px;
  margin: 18px 0 10px;
}
h1 {
  margin: 0;
  font-size: 18px;
  font-weight: 400;
}
h1 b {
  margin-inline-end: 4px;
  color: var(--accent);
  font: 700 clamp(44px, 11vw, 72px) / 1 var(--condensed);
}
.bottom {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px 16px;
  margin-top: 4px;
  font-size: 13px;
}
.bottom a {
  display: flex;
  flex: none;
  align-items: center;
  min-height: 44px;
  color: inherit;
}
p {
  margin: 0;
}
.shared > span {
  display: block;
}
p:not(.shared) > span + span::before {
  content: '· ';
}
/* Leaves more room for the map. */
.compact {
  padding-block-end: 10px;
}
.compact .packs {
  flex-wrap: nowrap;
  margin-inline: -16px;
  padding-inline: 16px;
  overflow-x: auto;
  scroll-padding-inline: 16px;
  scrollbar-width: none;
}
.compact .count {
  margin-block: 8px 6px;
}
.compact h1 b {
  font-size: 32px;
}
.compact progress {
  height: 8px;
}
</style>
