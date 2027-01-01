import { computed, reactive, ref } from 'vue'
import { readDrafts, writeDraft, type Draft } from '@/drafts'
import { progressKey, type Note } from '@/sync/space'

/** The form for the first note of an own topic. */
export const NEW_TOPIC = 'new-topic'
const ADD = 'add/'
const EDIT = 'edit/'

/**
 * The open forms on the page of an item or region. Their texts are kept on this device until they are
 * saved or cancelled, and such forms are open again when coming back.
 */
export function useNoteForms(spaceId: string, packId: string, subjectId: string) {
  const about = progressKey(packId, subjectId)
  const forms = reactive(readDrafts(spaceId, about))
  /** Opened by a tap, and not because there was a draft. */
  const justOpened = ref<string | null>(null)

  function open(key: string, draft: Draft) {
    forms.set(key, draft)
    justOpened.value = key
  }

  function update(key: string, change: Partial<Draft>) {
    const draft = { ...forms.get(key)!, ...change }
    forms.set(key, draft)
    const isTopicNamed = key === NEW_TOPIC && !!draft.topic.trim()
    const isWorthKeeping = isTopicNamed || draft.text.trim() !== (draft.base?.text ?? '')
    writeDraft(spaceId, about, key, isWorthKeeping ? draft : null)
  }

  function close(key: string) {
    forms.delete(key)
    writeDraft(spaceId, about, key, null)
  }

  const ofKind = (kind: string) =>
    [...forms].flatMap(([key, draft]) =>
      key.startsWith(kind) ? [[key.slice(kind.length), draft] as const] : [],
    )

  return {
    forms,
    justOpened,
    open,
    update,
    close,
    addKey: (topicKey: string) => ADD + topicKey,
    editKey: (noteId: string) => EDIT + noteId,
    /** Topics for which someone is writing a new note. */
    topics: computed(() => ofKind(ADD).map(([, { topic }]) => topic)),
    /** The notes that are being edited, as they were before. */
    edited: computed(() =>
      ofKind(EDIT).flatMap(([id, { base }]): [string, Note][] => (base ? [[id, base]] : [])),
    ),
  }
}
