import type { Pack, PackItem } from './types'

export interface Count {
  done: number
  total: number
}

type IsExplored = (packId: string, itemId: string) => boolean

/** Counts all items of a pack, or only the given ones. Retired items count towards neither number. */
export function countPack(
  pack: Pack,
  isExplored: IsExplored,
  items: PackItem[] = pack.items,
): Count {
  const current = items.filter((item) => !item.retired)
  const done = current.filter((item) => isExplored(pack.id, item.id)).length
  return { done, total: current.length }
}

export function countPacks(all: Pack[], isExplored: IsExplored): Count {
  const counts = all.map((pack) => countPack(pack, isExplored))
  return {
    done: counts.reduce((sum, { done }) => sum + done, 0),
    total: counts.reduce((sum, { total }) => sum + total, 0),
  }
}
