import { focusGroups } from '@/focus'
import { hasMap } from '@/map/shapes'
import { hasPages } from '@/packs/subject'
import type { Pack } from '@/packs/types'
import type { FocusEntry } from '@/sync/space'

/** What is in focus, the whole list, or the map. */
export type View = 'now' | 'all' | 'map'

export const viewNames: Record<View, string> = { now: 'Now', all: 'All', map: 'Map' }

/** Only packs with pages have something to show under "Now". */
export function viewsOf(pack: Pack): View[] {
  return [
    ...(hasPages(pack) ? ['now' as const] : []),
    'all',
    ...(hasMap(pack) ? ['map' as const] : []),
  ]
}

/** The part of the address that stands for a view. */
export function queryFor(pack: Pack, view: View): { view?: View } {
  return view === 'all' && !hasPages(pack) ? {} : { view }
}

/** The view in the address. Undefined if the address leaves it open, see `firstView`. */
export function viewIn(
  pack: Pack,
  { view, region }: { view?: unknown; region?: unknown },
): View | undefined {
  if (region) return 'all'
  const views = viewsOf(pack)
  if (view === undefined && views.includes('now')) return undefined
  return views.find((known) => known === view) ?? 'all'
}

/** Where to start when a list is opened. */
export function firstView(pack: Pack, focus: ReadonlyMap<string, FocusEntry>): View {
  return focusGroups(pack, focus).length && hasPages(pack) ? 'now' : 'all'
}
