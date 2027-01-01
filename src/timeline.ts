import { changesByDay, isRealDay, withoutEdit, type Change } from '@/changes'
import { plural } from '@/format'
import { people } from '@/incoming'
import { groupsByItem } from '@/packs/filter'
import { isRegion, type Subject } from '@/packs/subject'
import type { Pack, PackGroup } from '@/packs/types'
import type { Note, SharedEntry } from '@/sync/space'

/** An item or region on a day on which it was explored or written about. */
export interface TimelinePlace {
  key: string
  pack: Pack
  subject: Subject
  groups: PackGroup[]
  isExplored: boolean
  /** What was written on this day, latest first. */
  notes: [key: string, Note][]
}

export interface TimelineDay {
  /** YYYY-MM-DD, or null for dates that can't be right. */
  date: string | null
  /** Places with notes. */
  stories: TimelinePlace[]
  /** Places that were only ticked. */
  ticked: TimelinePlace[]
  /** "by Alex" if that is true for the whole day, otherwise who explored. Empty without names. */
  by: string
  /** Set if the authors of the notes still have to be named. */
  hasAuthors: boolean
}

export interface TimelineMonth {
  /** YYYY-MM, or null for dates that can't be right. They come last. */
  month: string | null
  explored: number
  notes: number
  days: TimelineDay[]
}

/**
 * When the places in these packs were explored, and when notes were written, newest first. Unlike recent
 * changes, it has nothing that was undone, edited or only planned.
 */
export function timelineOf(
  packs: Pack[],
  entries: ReadonlyMap<string, SharedEntry>,
  now = new Date(),
): TimelineMonth[] {
  const told = new Map<string, SharedEntry>()
  for (const [key, entry] of entries) {
    if ('text' in entry) told.set(key, withoutEdit(entry))
    else if ('done' in entry && entry.done) told.set(key, entry)
  }
  const groups = new Map(packs.map((pack) => [pack, groupsByItem(pack)]))
  const months: TimelineMonth[] = []
  for (const { date, changes } of changesByDay(packs, told, now)) {
    const month = date && date.slice(0, 7)
    let last = months.at(-1)
    if (!last || last.month !== month) {
      last = { month, explored: 0, notes: 0, days: [] }
      months.push(last)
    }
    const places = placesIn(changes, ({ pack, subject }) => {
      // A region belongs to the group of its items.
      const id = isRegion(subject) ? subject.items[0] : subject.id
      return groups.get(pack)?.get(id ?? '') ?? []
    })
    const notes = changes.filter(({ note }) => note).length
    last.notes += notes
    last.explored += changes.length - notes
    last.days.push({
      date,
      stories: places.filter((place) => place.notes.length),
      ticked: places.filter((place) => !place.notes.length),
      ...namesIn(changes),
    })
  }
  return months
}

/** Each place once, in the order of its latest change. */
function placesIn(changes: Change[], groupsOf: (change: Change) => PackGroup[]): TimelinePlace[] {
  const places = new Map<string, TimelinePlace>()
  for (const change of changes) {
    const { pack, subject, note } = change
    const key = `${pack.id}/${subject.id}`
    let place = places.get(key)
    if (!place) {
      place = { key, pack, subject, groups: groupsOf(change), isExplored: false, notes: [] }
      places.set(key, place)
    }
    if (note) place.notes.push([change.key, note])
    else place.isExplored = true
  }
  return [...places.values()]
}

/** Says each name as rarely as possible. */
function namesIn(changes: Change[]): Pick<TimelineDay, 'by' | 'hasAuthors'> {
  const [first, ...others] = new Set(changes.map(({ by }) => by))
  if (!others.length) return { by: first ? `by ${first}` : '', hasAuthors: false }
  const explorers = changes.filter(({ note }) => !note).map(({ by }) => by)
  const by = explorers.some(Boolean) ? `explored by ${people(explorers)}` : ''
  return { by, hasAuthors: true }
}

/** "12 explored · 3 notes" */
export function summaryOf({ explored, notes }: TimelineMonth): string {
  return [explored && `${explored} explored`, notes && plural(notes, 'note')]
    .filter(Boolean)
    .join(' · ')
}

/** When the list was created, if it can be true: nothing may have happened before. */
export function startOf(created: string | undefined, months: TimelineMonth[]): string | undefined {
  const earliest = months
    .filter(({ month }) => month)
    .at(-1)
    ?.days.at(-1)?.date
  return created && isRealDay(created) && earliest && created <= earliest ? created : undefined
}
