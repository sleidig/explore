import { clearDocument, IndexeddbPersistence } from 'y-indexeddb'
import type * as Y from 'yjs'

const databaseName = (spaceId: string) => `explore:${spaceId}`

/**
 * Loads the stored document into `doc` and saves every later change, until `doc` is destroyed.
 * Rejects if storage is blocked.
 */
export async function persistLocally(doc: Y.Doc, spaceId: string): Promise<void> {
  const persistence = new IndexeddbPersistence(databaseName(spaceId), doc)
  // whenSynced never settles if the database can't be opened, so wait for that first.
  await persistence._db
  await persistence.whenSynced
}

export async function deleteLocally(spaceId: string): Promise<void> {
  await clearDocument(databaseName(spaceId))
}
