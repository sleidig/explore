import { localMoment, today } from '@/format'
import { findSubject, hasPages, isRegion, type Subject } from '@/packs/subject'
import type { Pack } from '@/packs/types'
import type { Moment, Note, SharedEntry } from '@/sync/space'

/** What someone did last with a place or note, for messages and for the page with recent changes. */
export interface Change extends Moment {
  /** Name of the map in the document and key in it. */
  key: string
  pack: Pack
  subject: Subject
  what: 'explored' | 'redated' | 'unticked' | 'added' | 'edited' | 'started' | 'ended'
  /** The note that was added or edited. */
  note?: Note
  /** The day of exploring, if that is what was changed. */
  newDate?: string
}

/** Undefined for what these packs don't show. */
export function describeChange(packs: Pack[], key: string, entry: SharedEntry): Change | undefined {
  const [, packId, subjectId = ''] =
    'text' in entry ? ['', entry.pack, entry.subject] : key.split('/')
  const pack = packs.find(({ id }) => id === packId)
  const subject = pack && findSubject(pack, subjectId)
  const isShown = subject && ('done' in entry ? !isRegion(subject) : hasPages(pack))
  if (!isShown) return undefined
  const common = { key, pack, subject }
  if ('text' in entry) {
    const { edited } = entry
    return {
      ...common,
      ...momentOf(edited ?? entry),
      what: edited ? 'edited' : 'added',
      note: entry,
    }
  }
  if ('done' in entry && entry.done && entry.edited) {
    return { ...common, ...momentOf(entry.edited), what: 'redated', newDate: entry.date }
  }
  const tickOrFocus = { ...common, ...momentOf(entry) }
  if ('done' in entry) return { ...tickOrFocus, what: entry.done ? 'explored' : 'unticked' }
  return { ...tickOrFocus, what: entry.on ? 'started' : 'ended' }
}

const momentOf = ({ date, time, by }: Moment): Moment => ({ date, time, by })

export interface ChangeDay {
  /** YYYY-MM-DD, or null for dates that can't be right. They come last. */
  date: string | null
  changes: Change[]
}

export const FIRST_DAY = '1900-01-01'

const collator = new Intl.Collator('en', { numeric: true })

/** The latest change of everything in these packs, newest first. */
export function changesByDay(
  packs: Pack[],
  entries: ReadonlyMap<string, SharedEntry>,
  now = new Date(),
): ChangeDay[] {
  const latest = latestPossibleDay(now)
  const isUsable = (date: string) => isRealDay(date) && date <= latest
  const days = new Map<string | null, Change[]>()
  for (const [key, entry] of entries) {
    // An edit with a wrong date would hide when the note was written or the place explored.
    const isWrongEdit = 'edited' in entry && entry.edited && !isUsable(entry.edited.date)
    const change = describeChange(packs, key, isWrongEdit ? withoutEdit(entry) : entry)
    if (!change) continue
    const date = isUsable(change.date) ? change.date : null
    const day = days.get(date)
    if (day) day.push(change)
    else days.set(date, [change])
  }
  return [...days]
    .map(([date, changes]) => ({ date, changes: changes.sort(compareInDay) }))
    .sort((a, b) => compareText(b.date ?? '', a.date ?? ''))
}

/** As if it had been written like this at once. */
export const withoutEdit = (entry: SharedEntry): SharedEntry => ({ ...entry, edited: undefined })

/** Latest first, then those without a time. */
function compareInDay(a: Change, b: Change): number {
  return (
    compareText(b.time ?? '', a.time ?? '') ||
    collator.compare(a.subject.name, b.subject.name) ||
    compareText(a.key, b.key)
  )
}

const compareText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

/** In other time zones it can be tomorrow already. Anything later comes from a wrong clock. */
function latestPossibleDay(now: Date): string {
  return localMoment(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)).date
}

/** Whether a date can be entered as the day of exploring. Nobody here explored anything before 1900. */
export const canBeExplored = (date: string) =>
  isRealDay(date) && date >= FIRST_DAY && date <= today()

/** False for dates like 2026-02-31. */
export function isRealDay(date: string): boolean {
  const parsed = new Date(`${date}T00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(date)
}
