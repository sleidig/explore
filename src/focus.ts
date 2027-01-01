import { groupItems } from '@/packs/filter'
import type { Pack, PackItem, PackRegion } from '@/packs/types'
import { progressKey, type FocusEntry } from '@/sync/space'

export interface FocusGroup {
  /** Missing for items whose region is not in focus itself. */
  region?: PackRegion
  items: PackItem[]
}

/**
 * What is being explored now, latest first: regions together with their items that are in focus too,
 * then all other items.
 */
export function focusGroups(pack: Pack, focus: ReadonlyMap<string, FocusEntry>): FocusGroup[] {
  const since = (id: string) => {
    const entry = focus.get(progressKey(pack.id, id))
    return entry?.on ? `${entry.date} ${entry.time ?? ''}` : ''
  }
  const inFocus = <T extends { id: string }>(all: T[] = []) =>
    all
      .filter(({ id }) => since(id))
      .sort((a, b) => (since(a.id) < since(b.id) ? 1 : since(a.id) > since(b.id) ? -1 : 0))

  const regions = inFocus(pack.regions).map((region) => ({
    region,
    items: inFocus(groupItems(pack, region)),
  }))
  const grouped = new Set(regions.flatMap(({ items }) => items))
  const others = inFocus(pack.items).filter((item) => !grouped.has(item))
  return others.length ? [...regions, { items: others }] : regions
}

export function countLinks(groups: FocusGroup[]): number {
  return groups.reduce((sum, { region, items }) => sum + (region ? 1 : 0) + items.length, 0)
}

/** Only as many links as fit. */
export function firstLinks(groups: FocusGroup[], max: number): FocusGroup[] {
  const result: FocusGroup[] = []
  for (const { region, items } of groups) {
    const left = max - countLinks(result)
    if (left <= 0) break
    result.push({ ...(region && { region }), items: items.slice(0, region ? left - 1 : left) })
  }
  return result
}
