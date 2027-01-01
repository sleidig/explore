<script setup lang="ts">
import { computed, ref } from 'vue'
import { countLinks, firstLinks, focusGroups } from '@/focus'
import type { Pack } from '@/packs/types'
import { useProgressStore } from '@/stores/progress'
import SubjectLink from './SubjectLink.vue'

/** So that the list isn't pushed far down on a phone. */
const MAX_LINKS = 5

const props = defineProps<{ pack: Pack }>()
const store = useProgressStore()
const showsAll = ref(false)

const all = computed(() => focusGroups(props.pack, store.focus))
const count = computed(() => countLinks(all.value))
const groups = computed(() => (showsAll.value ? all.value : firstLinks(all.value, MAX_LINKS)))
</script>

<template>
  <section v-if="count" aria-labelledby="current-focus">
    <h2 id="current-focus">Current focus</h2>
    <ul>
      <li v-for="{ region, items } in groups" :key="region?.id ?? ''" :class="{ region }">
        <SubjectLink v-if="region" :pack-id="pack.id" :subject="region" hide-now>
          <span class="name">{{ region.name }}</span>
        </SubjectLink>
        <ul v-if="items.length">
          <li v-for="item in items" :key="item.id">
            <SubjectLink :pack-id="pack.id" :subject="item" hide-now>
              <span class="name">{{ item.name }}</span>
            </SubjectLink>
          </li>
        </ul>
      </li>
    </ul>
    <button
      v-if="count > MAX_LINKS"
      type="button"
      class="btn"
      :aria-expanded="showsAll"
      @click="showsAll = !showsAll"
    >
      {{ showsAll ? 'Show fewer' : `Show all ${count}` }}
    </button>
  </section>
</template>

<style scoped>
section {
  margin-block: 14px 18px;
  padding: 10px 12px 12px;
  border: 1px solid var(--line);
  border-inline-start: 6px solid var(--accent);
  border-radius: 8px;
  background: var(--card);
}
h2 {
  margin: 0;
  color: var(--muted);
  font-size: 14px;
  font-weight: 400;
}
ul {
  margin: 0;
  padding: 0;
  list-style: none;
}
li ul {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.region ul {
  padding-inline-start: 16px;
}
/* Or the items would seem to belong to the region before them. */
.region + li {
  margin-top: 12px;
  border-top: 1px solid var(--line);
}
.region + li:not(.region) {
  padding-top: 12px;
}
.name {
  font: 700 21px/1.1 var(--condensed);
  overflow-wrap: anywhere;
}
.region > a > .name {
  flex: 1 1 auto;
  font-size: 24px;
}
li li a {
  padding-inline: 12px 8px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--bg);
}
.btn {
  margin-top: 10px;
}
</style>
