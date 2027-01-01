import { describeChange, withoutEdit, type Change } from '@/changes'
import { plural } from '@/format'
import type { Pack } from '@/packs/types'
import { isSet, isVisibleChange } from '@/sync/compare'
import type { SharedEntry } from '@/sync/space'

type Entries = ReadonlyMap<string, SharedEntry>

/** What others have changed and no message has told yet: by key, with the entry from before. */
export type Incoming = ReadonlyMap<string, SharedEntry | undefined>

/**
 * Adds changes of others. Always compares with the state before the first of them, so what is undone
 * right away leaves nothing behind.
 */
export function addIncoming(
  incoming: Incoming,
  keys: Iterable<string>,
  before: Entries,
  after: Entries,
): Incoming {
  const result = new Map(incoming)
  for (const key of keys) {
    const original = result.has(key) ? result.get(key) : before.get(key)
    if (isVisibleChange(original, after.get(key))) result.set(key, original)
    else result.delete(key)
  }
  return result
}

/** Removes what was then changed on this device: what others did there is outdated. */
export function withoutKeys(incoming: Incoming, keys: Iterable<string>): Incoming {
  const result = new Map(incoming)
  for (const key of keys) result.delete(key)
  return result
}

/** Everything to tell about these packs. `entries` is the state now. */
export function incomingChanges(incoming: Incoming, packs: Pack[], entries: Entries): Change[] {
  return [...incoming].flatMap(([key, original]) => {
    const entry = latestState(original, entries.get(key))
    return (entry && describeChange(packs, key, entry)) ?? []
  })
}

/** Undefined if there is nothing to tell. */
function latestState(
  original: SharedEntry | undefined,
  entry: SharedEntry | undefined,
): SharedEntry | undefined {
  // What was edited before anyone here knew it is simply new.
  if (entry) return isSet(original) ? entry : withoutEdit(entry)
  // Deleted notes are not told, but may still come back.
  if (!original || 'text' in original) return undefined
  // These only disappear when someone undoes the first change of a place, which was their own.
  return 'done' in original ? { ...original, done: false } : { ...original, on: false }
}

/** One message for all changes, or null if there are none. */
export function incomingText(changes: Change[]): string | null {
  const [first] = changes
  if (!first) return null
  if (changes.length === 1) return changeText(first)
  return `${plural(changes.length, 'change')} from ${people(changes.map(({ by }) => by))}`
}

function changeText({ what, by, subject: { name } }: Change): string {
  const who = by || 'Someone'
  switch (what) {
    case 'explored':
    case 'unticked':
      return `${who} ${what} ${name}`
    case 'redated':
      return `${who} changed the date of ${name}`
    case 'added':
    case 'edited':
      return `${who} ${what} a note about ${name}`
    case 'started':
      return `${who} set the focus on ${name}`
    case 'ended':
      return `${who} ended the focus on ${name}`
  }
}

/** "Alex and Kim", or "others" if nobody has a name. */
export function people(all: string[]): string {
  const names = [...new Set(all.filter(Boolean))]
  const [first, second] = names
  if (!first) return 'others'
  if (names.length > 2 || all.includes('')) return `${first} and others`
  return second ? `${first} and ${second}` : first
}
