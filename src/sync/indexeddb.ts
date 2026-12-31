import { IndexeddbPersistence } from 'y-indexeddb'
import type * as Y from 'yjs'

/** Loads the stored document into `doc` and saves every later change. Rejects if storage is blocked. */
export async function persistLocally(doc: Y.Doc, name: string): Promise<void> {
  const persistence = new IndexeddbPersistence(`explore:${name}`, doc)
  // whenSynced never settles if the database can't be opened, so wait for that first.
  await persistence._db
  await persistence.whenSynced
}
