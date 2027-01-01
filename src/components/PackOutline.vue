<script setup lang="ts">
import { nextTick, useTemplateRef } from 'vue'
import type { OutlineGroup, Part } from '@/packs/outline'
import type { Pack } from '@/packs/types'
import { useProgressStore } from '@/stores/progress'
import ItemRow from './ItemRow.vue'
import OutlineHeading from './OutlineHeading.vue'
import RegionAbout from './RegionAbout.vue'

/** The list of a pack with regions: one heading after the other can be unfolded. */
defineProps<{ pack: Pack; groups: OutlineGroup[]; isOpen: (part: Part) => boolean }>()
const emit = defineEmits<{ toggle: [part: Part] }>()
const store = useProgressStore()

const partOf = ({ group, only }: OutlineGroup): Part =>
  only ? `region/${only.id}` : `group/${group.id}`

const root = useTemplateRef('root')
const find = (part: Part) =>
  [...(root.value?.querySelectorAll<HTMLElement>('[data-part]') ?? [])].find(
    ({ dataset }) => dataset.part === part,
  )

/** What is above a heading that sticks may be far away. Without it, the heading has to be found again. */
async function toggle(part: Part) {
  emit('toggle', part)
  await nextTick()
  const element = find(part)
  if (!element) return
  const visibleFrom = parseFloat(getComputedStyle(element).scrollMarginTop)
  if (element.getBoundingClientRect().top < visibleFrom) element.scrollIntoView()
}

defineExpose({
  /** Goes to a region that is unfolded already. */
  show(regionId: string) {
    const element = find(`region/${regionId}`)
    element?.scrollIntoView()
    element?.querySelector('button')?.focus({ preventScroll: true })
  },
})
</script>

<template>
  <div ref="root">
    <div v-for="entry in groups" :key="entry.group.id" :data-part="partOf(entry)">
      <OutlineHeading
        :pack="pack"
        :group="entry.group"
        :region="entry.only"
        :open="isOpen(partOf(entry))"
        :class="{ sticky: entry.only }"
        @toggle="toggle(partOf(entry))"
      />
      <template v-if="isOpen(partOf(entry))">
        <div
          v-for="{ region, items, isFound } in entry.sections"
          :key="region?.id ?? ''"
          :class="{ region: !entry.only }"
          :data-part="region && !entry.only ? `region/${region.id}` : undefined"
        >
          <OutlineHeading
            v-if="region && !entry.only"
            :pack="pack"
            :region="region"
            :open="isOpen(`region/${region.id}`)"
            class="sticky"
            @toggle="toggle(`region/${region.id}`)"
          />
          <div v-if="!region || isOpen(`region/${region.id}`)" class="content">
            <RegionAbout
              v-if="region && isFound"
              :pack="pack"
              :region="region"
              :heading="entry.only ? 'h3' : 'h4'"
              :open="isOpen(`about/${region.id}`)"
              :data-part="`about/${region.id}`"
              @toggle="toggle(`about/${region.id}`)"
            />
            <ul>
              <ItemRow
                v-for="item in items"
                :key="item.id"
                :item="item"
                :groups="undefined"
                :entry="store.entry(pack.id, item.id)"
                :disabled="store.status !== 'ready'"
                :pages-in="pack.id"
                @toggle="store.setDone(pack.id, item.id, $event)"
              />
            </ul>
          </div>
        </div>
      </template>
    </div>
  </div>
</template>

<style scoped>
ul {
  margin: 0;
  padding: 0;
  list-style: none;
}
/* So that it is always clear where in the list this is. */
.sticky {
  position: sticky;
  top: var(--controls);
}
.region,
.content {
  padding-inline-start: 12px;
}
[data-part] {
  scroll-margin-top: var(--controls);
}
/* Keeps what has the focus clear of everything that sticks, and of the toasts. */
.content :deep(:is(a, button, input, textarea, li)),
[data-part^='about'] {
  scroll-margin-block: calc(var(--controls) + 66px) 100px;
}
</style>
