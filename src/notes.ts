import { normalise } from '@/packs/filter'
import type { PackTopic } from '@/packs/types'
import type { Note } from '@/sync/space'

export type NoteEntry = [id: string, note: Note]

export interface TopicNotes {
  /** The same for all ways to write the topic. */
  key: string
  /** For new notes: the ID of a topic of the pack, or the name of an own topic. */
  topic: string
  name: string
  hint?: string
  /** Newest first. */
  notes: NoteEntry[]
}

/** Equal for names that only differ in case, accents or punctuation. */
function nameKey(name: string): string {
  // Names in emojis, for example, have nothing else to compare.
  return normalise(name) || name.trim()
}

/** Finds out which topic is meant: one of the pack, by ID or name, or an own one. */
export function topicKey(topics: PackTopic[], topic: string): string {
  const known = findTopic(topics, topic)
  return known ? `pack/${known.id}` : `own/${nameKey(topic)}`
}

export function topicName(topics: PackTopic[], topic: string): string {
  return findTopic(topics, topic)?.name ?? topic
}

function findTopic(topics: PackTopic[], topic: string): PackTopic | undefined {
  const key = nameKey(topic)
  return topics.find(({ id, name }) => id === topic || nameKey(name) === key)
}

/**
 * All topics with their notes: first those of the pack, then own ones by name. An own topic exists while
 * it has notes, or is in `alsoShown`, such as the topic of a note that is being edited.
 */
export function notesByTopic(
  topics: PackTopic[],
  notes: NoteEntry[],
  alsoShown: string[] = [],
): TopicNotes[] {
  const result = new Map<string, TopicNotes>()
  const find = (topic: string, name = topic, hint?: string) => {
    const key = topicKey(topics, topic)
    const found = result.get(key) ?? { key, topic, name, ...(hint && { hint }), notes: [] }
    result.set(key, found)
    return found
  }
  for (const { id, name, hint } of topics) find(id, name, hint)
  // The oldest note decides how the name is written, so that it is the same for everyone.
  const oldestFirst = [...notes].sort(compareAge)
  for (const entry of oldestFirst) find(entry[1].topic).notes.unshift(entry)
  for (const topic of alsoShown) find(topic)

  const all = [...result.values()]
  const own = all.splice(topics.length)
  return [...all, ...own.sort((a, b) => collator.compare(a.name, b.name))]
}

/** Has more lines than fit on a phone next to other notes. */
export const isLongText = (text: string) => text.length > 400 || text.split('\n').length > 8

const collator = new Intl.Collator('en', { numeric: true })

function compareAge([idA, a]: NoteEntry, [idB, b]: NoteEntry): number {
  const moment = ({ date, time = '' }: Note) => `${date} ${time}`
  const [first, second] = [moment(a) + idA, moment(b) + idB]
  return first < second ? -1 : first > second ? 1 : 0
}
