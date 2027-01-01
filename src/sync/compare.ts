import * as Y from 'yjs'
import {
  readFocus,
  readName,
  readNotes,
  readPackIds,
  readProgress,
  spaceMaps,
  type Note,
  type SharedEntry,
} from './space'

/** What someone would notice when one state of a list turns into another. */
export interface Changes {
  added: number
  /** Still explored, but with another date or name. */
  changed: number
  unticked: number
  notesAdded: number
  notesChanged: number
  notesDeleted: number
  /** Started or ended, or with another date or name. */
  focusChanged: number
  newName: string | null
  packsAdded: string[]
  packsRemoved: string[]
}

export function compare(before: Y.Doc, after: Y.Doc): Changes {
  const ticks = countChanges(readProgress(before), readProgress(after))
  const notes = countChanges(readNotes(before), readNotes(after), isOtherNote)
  const focus = countChanges(readFocus(before), readFocus(after))
  const packsBefore = readPackIds(before)
  const packsAfter = readPackIds(after)
  return {
    added: ticks.added,
    changed: ticks.changed,
    unticked: ticks.removed,
    notesAdded: notes.added,
    notesChanged: notes.changed,
    notesDeleted: notes.removed,
    focusChanged: focus.added + focus.changed + focus.removed,
    newName: readName(before) === readName(after) ? null : readName(after),
    packsAdded: packsAfter.filter((id) => !packsBefore.includes(id)),
    packsRemoved: packsBefore.filter((id) => !packsAfter.includes(id)),
  }
}

function countChanges<T extends SharedEntry>(
  before: Map<string, T>,
  after: Map<string, T>,
  isOther: (a: T, b: T) => boolean = isVisibleChange,
) {
  const counts = { added: 0, changed: 0, removed: 0 }
  for (const key of new Set([...before.keys(), ...after.keys()])) {
    const [old, current] = [before.get(key), after.get(key)]
    if (!isSet(old)) counts.added += Number(isSet(current))
    else if (!isSet(current)) counts.removed++
    else if (isOther(old, current)) counts.changed++
  }
  return counts
}

/** Both as read from a document, where the fields are always in the same order. */
const isOtherNote = (a: Note, b: Note) => JSON.stringify(a) !== JSON.stringify(b)

/** False for what is unticked or no longer in focus. That looks the same as if it never was. */
export function isSet<T extends SharedEntry>(entry: T | undefined): entry is T {
  if (!entry) return false
  return 'text' in entry || ('on' in entry ? entry.on : entry.done)
}

/** Whether the list looks different. It shows who did something and on which day, but no time. */
export function isVisibleChange(
  before: SharedEntry | undefined,
  after: SharedEntry | undefined,
): boolean {
  if (!isSet(before) || !isSet(after)) return isSet(before) !== isSet(after)
  if ('text' in before && 'text' in after) return before.text !== after.text
  return before.date !== after.date || before.by !== after.by
}

export function hasChanges({ newName, packsAdded, packsRemoved, ...counts }: Changes): boolean {
  const packChanges = packsAdded.length + packsRemoved.length
  return newName !== null || packChanges > 0 || Object.values(counts).some((count) => count > 0)
}

/** A separate document with the content of both. Neither of them is modified. */
export function merged(a: Y.Doc, b: Y.Doc): Y.Doc {
  const result = new Y.Doc()
  Y.applyUpdate(result, Y.encodeStateAsUpdate(a))
  Y.applyUpdate(result, Y.encodeStateAsUpdate(b))
  return result
}

/** False if merging would mix up two lists, or replace the invite secret of this one. */
export function isSameSpace(a: Y.Doc, b: Y.Doc): boolean {
  const [metaA, metaB] = [spaceMaps(a).meta, spaceMaps(b).meta]
  return ['spaceId', 'secret'].every((key) => metaA.get(key) === metaB.get(key))
}
