<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { useProgressStore } from '@/stores/progress'
import { useSpacesStore } from '@/stores/spaces'
import ListBackLink from './ListBackLink.vue'
import SignHeader from './SignHeader.vue'
import SyncStatus from './SyncStatus.vue'
import ViewSwitch from './ViewSwitch.vue'

/** For the two pages about what has happened in a list. */
const props = defineProps<{ spaceId: string; title: string }>()
const store = useProgressStore()
const spaces = useSpacesStore()

/** The copy on this device is known before the list has loaded. */
const name = computed(() => store.name || spaces.find(props.spaceId)?.name)
</script>

<template>
  <SignHeader>
    <ListBackLink :name="name" />
    <div class="heading">
      <h1 class="title">{{ title }}</h1>
      <!-- Replaces the page, so that going back leads to the list. -->
      <ViewSwitch aria-label="View">
        <RouterLink :to="{ name: 'timeline' }" replace>Timeline</RouterLink>
        <RouterLink :to="{ name: 'changes' }" replace>Recent changes</RouterLink>
      </ViewSwitch>
    </div>
    <p><SyncStatus /></p>
  </SignHeader>
</template>

<style scoped>
.heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
}
p {
  margin: 8px 0 0;
  font-size: 13px;
}
</style>
