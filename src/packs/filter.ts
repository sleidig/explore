import type { Pack, PackGroup, PackItem, PackRegion } from './types'

export interface ListFilter {
  /** Show only this group, in its own order. */
  groupId: string | null
  query: string
  hideExplored: boolean
  alphabetical: boolean
}

const collator = new Intl.Collator('en', { numeric: true })

/** Makes texts comparable for search: ignores case, diacritics and punctuation, and treats ß as ss. */
export function normalise(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/ß/g, 'ss')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

/** The items of a group or region. */
export function groupItems(pack: Pack, group: PackGroup | PackRegion): PackItem[] {
  const byId = new Map(pack.items.map((item) => [item.id, item]))
  return group.items.flatMap((id) => byId.get(id) ?? [])
}

/** Which groups each item belongs to, by item ID. */
export function groupsByItem(pack: Pack): Map<string, PackGroup[]> {
  const result = new Map<string, PackGroup[]>()
  for (const group of pack.groups ?? []) {
    for (const id of group.items) result.set(id, [...(result.get(id) ?? []), group])
  }
  return result
}

export function filterItems(
  pack: Pack,
  { groupId, query, hideExplored, alphabetical }: ListFilter,
  isExplored: (item: PackItem) => boolean,
): PackItem[] {
  const group = pack.groups?.find(({ id }) => id === groupId)
  const search = normalise(query)
  const items = (group ? groupItems(pack, group) : pack.items).filter((item) => {
    const explored = isExplored(item)
    if (explored ? hideExplored : item.retired) return false
    return normalise(item.name).includes(search)
  })
  return alphabetical ? items.sort((a, b) => collator.compare(a.name, b.name)) : items
}

export interface ListSection {
  /** Its name is shown above the items. */
  region?: PackRegion
  items: PackItem[]
}

/**
 * Makes regions visible in the list, if the pack has any: as headings while a group is shown in its own
 * order, and as results of their own when searching. `items` are those that match the filter.
 */
export function listSections(pack: Pack, filter: ListFilter, items: PackItem[]): ListSection[] {
  const { regions = [], groups } = pack
  const group = groups?.find(({ id }) => id === filter.groupId)
  const search = normalise(filter.query)
  if (search) {
    const found = regions.filter(
      (region) =>
        normalise(region.name).includes(search) &&
        (!group || region.items.some((id) => group.items.includes(id))),
    )
    return [...found.map((region) => ({ region, items: [] })), { items }]
  }
  if (!regions.length || !group || filter.alphabetical) return [{ items }]

  const inRegion = new Set(regions.flatMap((region) => region.items))
  return [
    ...regions.map((region) => ({
      region,
      items: items.filter(({ id }) => region.items.includes(id)),
    })),
    { items: items.filter(({ id }) => !inRegion.has(id)) },
  ].filter((section) => section.items.length)
}
