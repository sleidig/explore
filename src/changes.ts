import { localMoment } from '@/format'
import type { Pack, PackItem } from '@/packs/types'
import { progressKey, type ProgressEntry } from '@/sync/space'

/** The latest state of a place that someone has ticked or unticked. */
export interface PlaceChange {
  key: string
  pack: Pack
  item: PackItem
  entry: ProgressEntry
}

export interface ChangeDay {
  /** YYYY-MM-DD, or null for dates that can't be right. They come last. */
  date: string | null
  changes: PlaceChange[]
}

const collator = new Intl.Collator('en', { numeric: true })

/** All places of these packs with an entry, newest first. Entries for anything else are left out. */
export function changesByDay(
  packs: Pack[],
  entries: ReadonlyMap<string, ProgressEntry>,
  now = new Date(),
): ChangeDay[] {
  const latest = latestPossibleDay(now)
  const days = new Map<string | null, PlaceChange[]>()
  for (const pack of packs) {
    for (const item of pack.items) {
      const key = progressKey(pack.id, item.id)
      const entry = entries.get(key)
      if (!entry) continue
      const date = isRealDay(entry.date) && entry.date <= latest ? entry.date : null
      const day = days.get(date)
      if (day) day.push({ key, pack, item, entry })
      else days.set(date, [{ key, pack, item, entry }])
    }
  }
  return [...days]
    .map(([date, changes]) => ({ date, changes: changes.sort(compareInDay) }))
    .sort((a, b) => compareText(b.date ?? '', a.date ?? ''))
}

/** Latest first, then those without a time. */
function compareInDay(a: PlaceChange, b: PlaceChange): number {
  return (
    compareText(b.entry.time ?? '', a.entry.time ?? '') ||
    collator.compare(a.item.name, b.item.name)
  )
}

const compareText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

/** In other time zones it can be tomorrow already. Anything later comes from a wrong clock. */
function latestPossibleDay(now: Date): string {
  return localMoment(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)).date
}

/** False for dates like 2026-02-31. */
function isRealDay(date: string): boolean {
  const parsed = new Date(`${date}T00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(date)
}
