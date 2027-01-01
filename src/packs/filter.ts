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
