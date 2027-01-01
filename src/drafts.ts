import { readNote, type Note } from '@/sync/space'

// Texts that aren't saved yet, on this device only. Each has an own entry, so that tabs don't
// overwrite each other's.
const PREFIX = 'explore:draft'

export interface Draft {
  /** ID of a topic of the pack or name of an own topic. Also empty while an own topic has no name yet. */
  topic: string
  text: string
  /** The note that is being edited, as it was then. */
  base?: Note
}

/** What drafts are about: `<packId>/<subject>`, in one list. */
const prefixOf = (spaceId: string, about = '') => `${PREFIX}/${spaceId}/${about && `${about}/`}`

/** All drafts about an item or region. The keys say which form they belong to. */
export function readDrafts(spaceId: string, about: string): Map<string, Draft> {
  const prefix = prefixOf(spaceId, about)
  const drafts = new Map<string, Draft>()
  for (const key of keysWith(prefix)) {
    try {
      const stored = JSON.parse(localStorage.getItem(key) ?? '') as Partial<Draft>
      const { topic, text } = stored
      const base = readNote(stored.base)
      if (typeof topic !== 'string' || typeof text !== 'string') continue
      drafts.set(key.slice(prefix.length), { topic, text, ...(base && { base }) })
    } catch {
      // Not written by this app.
    }
  }
  return drafts
}

export function writeDraft(spaceId: string, about: string, key: string, draft: Draft | null) {
  const fullKey = prefixOf(spaceId, about) + key
  try {
    if (draft) localStorage.setItem(fullKey, JSON.stringify(draft))
    else localStorage.removeItem(fullKey)
  } catch (error) {
    // The form still has the text.
    console.error('Could not keep a draft', error)
  }
}

export function forgetDrafts(spaceId: string) {
  for (const key of keysWith(prefixOf(spaceId))) localStorage.removeItem(key)
}

const keysWith = (prefix: string) =>
  Object.keys(localStorage).filter((key) => key.startsWith(prefix))
