import { filterItems, groupItems, normalise, type ListFilter } from './filter'
import type { Pack, PackGroup, PackItem, PackRegion } from './types'

/** A region with its items, or what is in no region. */
export interface OutlineSection {
  region?: PackRegion
  items: PackItem[]
  /** False if a search has found only items, and not the region itself. */
  isFound: boolean
}

export interface OutlineGroup {
  group: PackGroup
  /** Set if the whole group is one region, which then needs no level of its own. */
  only?: PackRegion
  sections: OutlineSection[]
}

/** With regions, a list can be unfolded: groups, in them regions, and in them items. */
export const hasOutline = (pack: Pack) => !!pack.regions?.length

/**
 * What the filter leaves of a pack with regions. Searching for a group or region finds everything in it.
 * Groups and regions without any items left are missing. `groupId` has no effect.
 */
export function outline(
  pack: Pack,
  filter: ListFilter,
  isExplored: (item: PackItem) => boolean,
): OutlineGroup[] {
  const search = normalise(filter.query)
  const matches = ({ name }: { name: string }) => normalise(name).includes(search)
  const all = { ...filter, groupId: null, query: '' }
  const shown = new Set(filterItems(pack, all, isExplored))

  return (pack.groups ?? []).flatMap((group) => {
    const inGroup = groupItems(pack, group)
    const isGroupFound = matches(group)
    const section = (items: PackItem[], region?: PackRegion): OutlineSection => {
      const isFound = isGroupFound || (!!region && matches(region))
      return {
        ...(region && { region }),
        items: items.filter((item) => shown.has(item) && (isFound || matches(item))),
        isFound,
      }
    }
    const regions = pack.regions?.filter(({ items }) =>
      items.some((id) => group.items.includes(id)),
    )
    const inRegions = new Set(regions?.flatMap(({ items }) => items))
    const rest = inGroup.filter(({ id }) => !inRegions.has(id))
    const sections = [
      ...(regions ?? []).map((region) =>
        section(
          inGroup.filter(({ id }) => region.items.includes(id)),
          region,
        ),
      ),
      section(rest),
    ].filter(({ items }) => items.length)
    const only = regions?.length === 1 && !rest.length ? regions[0] : undefined
    return sections.length ? [{ group, ...(only && { only }), sections }] : []
  })
}

/** What can be unfolded, with the ID of the group or region. */
export type Part = `${'group' | 'region' | 'about'}/${string}`

/** What has to be unfolded to see this item, or what belongs to this region. */
export function partsAround(pack: Pack, id: string): Part[] {
  const region = pack.regions?.find((region) => region.id === id || region.items.includes(id))
  const group = pack.groups?.find(({ items }) => items.includes(region?.items[0] ?? id))
  return [
    ...(group ? [`group/${group.id}` as const] : []),
    ...(region ? [`region/${region.id}` as const] : []),
  ]
}
