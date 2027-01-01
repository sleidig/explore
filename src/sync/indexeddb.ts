import { clearDocument, IndexeddbPersistence, PREFERRED_TRIM_SIZE } from 'y-indexeddb'
import type * as Y from 'yjs'

const databaseName = (spaceId: string) => `explore:${spaceId}`

/**
 * Loads the stored document into `doc` and saves every later change, until `doc` is destroyed.
 * Rejects if storage is blocked.
 */
export async function persistLocally(doc: Y.Doc, spaceId: string): Promise<void> {
  const persistence = new IndexeddbPersistence(databaseName(spaceId), doc)
  saveAtOnce(persistence, doc)
  // whenSynced never settles if the database can't be opened, so wait for that first.
  await persistence._db
  await persistence.whenSynced
}

/**
 * A browser only completes a write after telling the page that it worked. If the page is closed or
 * reloaded before that, which is likely on a slow device, the change is lost. `commit` prevents that, but
 * y-indexeddb doesn't call it. It still stores many small changes as one from time to time.
 */
function saveAtOnce(persistence: IndexeddbPersistence, doc: Y.Doc) {
  const merge = persistence._storeUpdate
  doc.off('update', merge)
  persistence._storeUpdate = (update: Uint8Array, origin: unknown) => {
    const { db } = persistence
    // What changes before the database is open is stored when it opens.
    if (!db || origin === persistence) return
    if (persistence._dbsize >= PREFERRED_TRIM_SIZE) return merge(update, origin)
    const transaction = db.transaction('updates', 'readwrite')
    transaction.objectStore('updates').add(update)
    transaction.commit()
    persistence._dbsize++
  }
  // Ends with the document, as y-indexeddb takes this function off itself.
  doc.on('update', persistence._storeUpdate)
}

export async function deleteLocally(spaceId: string): Promise<void> {
  await clearDocument(databaseName(spaceId))
}
