<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import type { Pack } from '@/packs/types'
import { useProgressStore } from '@/stores/progress'
import { useSpacesStore } from '@/stores/spaces'
import OverviewLink from './OverviewLink.vue'
import ProgressBar from './ProgressBar.vue'
import SignHeader from './SignHeader.vue'
import SyncStatus from './SyncStatus.vue'

const props = defineProps<{ pack: Pack | undefined }>()
const store = useProgressStore()
const spaces = useSpacesStore()

const count = computed(() => props.pack && store.count(props.pack))
const space = computed(() => spaces.find(store.openId ?? ''))
/** The copy on this device is known before the list has loaded or arrived. */
const name = computed(() => store.name || space.value?.name)
/** Its status can be longer, and gets an own line. */
const isShared = computed(() => space.value?.live !== undefined)
</script>

<template>
  <SignHeader>
    <div class="top">
      <OverviewLink />
      <span class="list-name">{{ name }}</span>
    </div>
    <nav v-if="store.status !== 'waiting'" aria-label="Parts of this list">
      <RouterLink v-for="p in store.enabledPacks" :key="p.id" :to="{ params: { packId: p.id } }">
        {{ p.title }}
      </RouterLink>
    </nav>
    <template v-if="pack && count">
      <h1>
        <b>{{ count.done }}</b> of {{ count.total }} explored
      </h1>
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
nav {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  /* Avoids a jump when the packs appear. */
  min-height: 44px;
}
nav a {
  display: flex;
  align-items: center;
  min-height: 44px;
  padding: 8px 18px;
  border: 2px solid rgb(255 255 255 / 35%);
  border-radius: 22px;
  color: #fff;
  font: 700 19px/1 var(--condensed);
  text-decoration: none;
}
nav a[aria-current='page'] {
  border-color: #fff;
  background: #fff;
  color: var(--sign);
}
h1 {
  margin: 18px 0 10px;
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
</style>
