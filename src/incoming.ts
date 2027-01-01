import { plural } from '@/format'
import type { Pack } from '@/packs/types'
import { isVisibleChange } from '@/sync/compare'
import { progressKey, type ProgressEntry } from '@/sync/space'

type Entries = ReadonlyMap<string, ProgressEntry>

/** What others have changed and no message has told yet: by key, with the entry from before. */
export type Incoming = ReadonlyMap<string, ProgressEntry | undefined>

/**
 * Adds changes of others. Always compares with the state before the first of them, so a tick that is
 * undone right away leaves nothing behind.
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

/** Removes places that were then changed on this device: what others did there is outdated. */
export function withoutKeys(incoming: Incoming, keys: Iterable<string>): Incoming {
  const result = new Map(incoming)
  for (const key of keys) result.delete(key)
  return result
}

/** One message for all changes to places of these packs, or null if there are none. */
export function incomingText(incoming: Incoming, packs: Pack[], entries: Entries): string | null {
  const changes = packs.flatMap((pack) =>
    pack.items.flatMap((item) => {
      const key = progressKey(pack.id, item.id)
      if (!incoming.has(key)) return []
      const entry = entries.get(key)
      // Entries only disappear when someone undoes the first tick of a place, which was their own.
      const by = (entry ?? incoming.get(key))?.by ?? ''
      return [{ name: item.name, done: entry?.done ?? false, by }]
    }),
  )
  const [first] = changes
  if (!first) return null
  if (changes.length === 1) {
    return `${first.by || 'Someone'} ${first.done ? 'explored' : 'unticked'} ${first.name}`
  }
  return `${plural(changes.length, 'change')} from ${people(changes.map(({ by }) => by))}`
}

function people(all: string[]): string {
  const names = [...new Set(all.filter(Boolean))]
  const [first, second] = names
  if (!first) return 'others'
  if (names.length > 2 || all.includes('')) return `${first} and others`
  return second ? `${first} and ${second}` : first
}
