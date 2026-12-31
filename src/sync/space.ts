import * as Y from 'yjs'
import { uuid } from './uuid'

/** Raise only for changes that older app versions would misread. */
export const SCHEMA_VERSION = 1

export interface ProgressEntry {
  done: boolean
  /** Local calendar date, YYYY-MM-DD. */
  date: string
  by: string
}

/** Typed access to the shared Yjs document of one space (layout: see README, "Progress store"). */
export function spaceMaps(doc: Y.Doc) {
  return {
    meta: doc.getMap<string | number>('meta'),
    packs: doc.getMap<true>('packs'),
    progress: doc.getMap<ProgressEntry>('progress'),
  }
}

export function progressKey(packId: string, itemId: string): string {
  return `${packId}/${itemId}`
}

/** Call only when creating a space, never as a default for a joined one. */
export function initSpace(doc: Y.Doc, name: string, packIds: string[], today: string): void {
  const { meta, packs } = spaceMaps(doc)
  doc.transact(() => {
    meta.set('schemaVersion', SCHEMA_VERSION)
    meta.set('spaceId', uuid())
    meta.set('name', name)
    meta.set('created', today)
    for (const id of packIds) packs.set(id, true)
  })
}

export function isInitialised(doc: Y.Doc): boolean {
  return spaceMaps(doc).meta.has('schemaVersion')
}

/** True if a newer app version wrote this document in a way we can't safely edit. */
export function needsNewerApp(doc: Y.Doc): boolean {
  return Number(spaceMaps(doc).meta.get('schemaVersion') ?? 0) > SCHEMA_VERSION
}
