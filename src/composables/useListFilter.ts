import { computed, reactive, watch, type Ref } from 'vue'
import { filterItems, type ListFilter } from '@/packs/filter'
import { hasOutline, outline } from '@/packs/outline'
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
  const groups = computed(() =>
    hasOutline(pack.value) ? outline(pack.value, filter, isExplored) : [],
  )
  /** In one list. With regions, a group is only chosen on the map, and the same is found as in `groups`. */
  const items = computed(() => {
    if (!hasOutline(pack.value)) return filterItems(pack.value, filter, isExplored)
    const found = new Set(groups.value.flatMap(({ sections }) => sections.flatMap((s) => s.items)))
    const all = { ...filter, groupId: null, query: '' }
    return filterItems(pack.value, all, isExplored).filter((item) => found.has(item))
  })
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

  return { filter, groups, items, mapItems, toggleGroup, clear }
}
