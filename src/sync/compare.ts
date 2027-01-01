import * as Y from 'yjs'
import { readName, readPackIds, readProgress, spaceMaps, type ProgressEntry } from './space'

/** What someone would notice when one state of a list turns into another. */
export interface Changes {
  added: number
  /** Still explored, but with another date or name. */
  changed: number
  unticked: number
  newName: string | null
  packsAdded: string[]
  packsRemoved: string[]
}

export function compare(before: Y.Doc, after: Y.Doc): Changes {
  const changes = { added: 0, changed: 0, unticked: 0 }
  const old = readProgress(before)
  const current = readProgress(after)
  for (const [key, entry] of current) {
    const previous = old.get(key)
    if (entry.done && !previous?.done) changes.added++
    else if (!entry.done && previous?.done) changes.unticked++
    else if (isVisibleChange(previous, entry)) changes.changed++
  }
  for (const [key, previous] of old) {
    if (previous.done && !current.has(key)) changes.unticked++
  }
  const packsBefore = readPackIds(before)
  const packsAfter = readPackIds(after)
  return {
    ...changes,
    newName: readName(before) === readName(after) ? null : readName(after),
    packsAdded: packsAfter.filter((id) => !packsBefore.includes(id)),
    packsRemoved: packsBefore.filter((id) => !packsAfter.includes(id)),
  }
}

/** Whether the list looks different. It shows who ticked a place and on which day, but no time. */
export function isVisibleChange(
  before: ProgressEntry | undefined,
  after: ProgressEntry | undefined,
): boolean {
  if (!before?.done || !after?.done) return !!before?.done !== !!after?.done
  return before.date !== after.date || before.by !== after.by
}

export function hasChanges({ added, changed, unticked, newName, ...packs }: Changes): boolean {
  const packChanges = packs.packsAdded.length + packs.packsRemoved.length
  return added + changed + unticked + packChanges > 0 || newName !== null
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
