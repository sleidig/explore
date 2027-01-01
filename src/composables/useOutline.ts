import { reactive, watch, type Ref } from 'vue'
import { readDrafts } from '@/drafts'
import { partsAround, type Part } from '@/packs/outline'
import type { Pack } from '@/packs/types'
import { useProgressStore } from '@/stores/progress'
import { progressKey } from '@/sync/space'

/** Which parts of a list with regions are unfolded. */
export function useOutline(pack: Ref<Pack>, query: () => string) {
  const store = useProgressStore()
  const unfolded = reactive(new Set<Part>())
  /** While searching, everything found is unfolded at first. Afterwards it is as before. */
  const foldedInSearch = reactive(new Set<Part>())
  watch(query, () => foldedInSearch.clear())

  const isSearched = (part: Part) => !!query().trim() && !part.startsWith('about/')

  function isOpen(part: Part): boolean {
    return isSearched(part) ? !foldedInSearch.has(part) : unfolded.has(part)
  }

  function toggle(part: Part) {
    const parts = isSearched(part) ? foldedInSearch : unfolded
    if (!parts.delete(part)) parts.add(part)
  }

  const unfold = (parts: Part[]) => parts.forEach((part) => unfolded.add(part))

  /** Folds everything, except what is in focus and where someone was writing about a region. */
  function reset() {
    unfolded.clear()
    const { items, regions = [] } = pack.value
    for (const { id } of [...regions, ...items]) {
      if (store.focusOf(pack.value.id, id)?.on) unfold(partsAround(pack.value, id))
    }
    for (const { id } of regions) {
      if (readDrafts(store.openId ?? '', progressKey(pack.value.id, id)).size) openAbout(id)
    }
  }

  function openAbout(regionId: string) {
    unfold([...partsAround(pack.value, regionId), `about/${regionId}`])
  }

  return { isOpen, toggle, reset, openAbout }
}
