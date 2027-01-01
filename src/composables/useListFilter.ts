import { computed, reactive, watch, type Ref } from 'vue'
import { filterItems, listSections, type ListFilter } from '@/packs/filter'
import type { Pack, PackItem } from '@/packs/types'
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

  const isExplored = (item: PackItem) => !!store.entry(pack.value.id, item.id)?.done
  const items = computed(() => filterItems(pack.value, filter, isExplored))
  const sections = computed(() => listSections(pack.value, filter, items.value))
  /** The map shows what is explored, so it doesn't hide it. */
  const mapItems = computed(() =>
    filterItems(pack.value, { ...filter, hideExplored: false }, isExplored),
  )

  function toggleGroup(id: string) {
    filter.groupId = filter.groupId === id ? null : id
  }

  function clear() {
    Object.assign(filter, { groupId: null, query: '', hideExplored: false })
  }

  watch(pack, () => (filter.groupId = null))

  return { filter, sections, mapItems, toggleGroup, clear }
}
