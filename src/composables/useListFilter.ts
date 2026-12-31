import { computed, reactive, watch, type Ref } from 'vue'
import { filterItems, type ListFilter } from '@/packs/filter'
import type { Pack } from '@/packs/types'
import { useProgressStore } from '@/stores/progress'

/** Filter settings for the shown list, and the items that match them. */
export function useListFilter(pack: Ref<Pack>) {
  const store = useProgressStore()
  const filter = reactive<ListFilter>({
    groupId: null,
    query: '',
    hideExplored: false,
    alphabetical: false,
  })

  const items = computed(() =>
    filterItems(pack.value, filter, (item) => !!store.entry(pack.value.id, item.id)?.done),
  )

  function toggleGroup(id: string) {
    filter.groupId = filter.groupId === id ? null : id
  }

  function clear() {
    Object.assign(filter, { groupId: null, query: '', hideExplored: false })
  }

  watch(pack, () => (filter.groupId = null))

  return { filter, items, toggleGroup, clear }
}
