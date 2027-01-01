import { computed, ref, shallowRef, watch, type ShallowRef } from 'vue'
import { defineStore } from 'pinia'
import * as Y from 'yjs'
import { localMoment } from '@/format'
import { addIncoming, withoutKeys, type Incoming } from '@/incoming'
import { selectPacks } from '@/packs'
import { countPack, countPacks } from '@/packs/count'
import type { Pack, PackItem } from '@/packs/types'
import { keepConnected, type LiveStatus } from '@/sync/connection'
import { readSecret } from '@/sync/envelope'
import { isFromOthers, startExchange } from '@/sync/exchange'
import { persistLocally } from '@/sync/indexeddb'
import {
  cleanLines,
  cleanText,
  isInitialised,
  MAX_NOTE,
  MAX_TOPIC,
  needsNewerApp,
  progressKey,
  readCreated,
  readFocus,
  readName,
  readNote,
  readNotes,
  readPackIds,
  readProgress,
  spaceMaps,
  type EntryMap,
  type FocusEntry,
  type Note,
  type ProgressEntry,
  type SharedEntry,
} from '@/sync/space'
import { connectTabs } from '@/sync/tabs'
import { uuid } from '@/sync/uuid'
import { useSpacesStore } from './spaces'

export type Status =
  | 'loading'
  | 'slow'
  | 'ready'
  /** Joined by invite, and nobody has sent the content yet. */
  | 'waiting'
  | 'missing'
  | 'needs-update'
  | 'storage-error'
  | 'save-error'

/** The latest change of a tick or focus, or a deleted note, with what is needed to undo it. */
export interface LastChange {
  map: EntryMap
  key: string
  /** Undefined if the entry was deleted. */
  value: SharedEntry | undefined
  previous: SharedEntry | undefined
}

/** What someone writes. The rest of a note is added when saving. */
export type NoteDraft = Pick<Note, 'pack' | 'subject' | 'topic' | 'text'>

export const SLOW_AFTER_MS = 10_000

/** The open list. At most one is open at a time. */
export const useProgressStore = defineStore('progress', () => {
  const spaces = useSpacesStore()

  // Deliberately not reactive: Vue must not proxy Yjs types. The refs below mirror the document instead.
  // Every opened space gets a new document, so that nothing can end up in the wrong one.
  let doc: Y.Doc | null = null
  let slowTimer: ReturnType<typeof setTimeout> | undefined

  const openId = ref<string | null>(null)
  const status = ref<Status>('loading')
  const name = ref('')
  const created = ref<string>()
  const entries = shallowRef<ReadonlyMap<string, ProgressEntry>>(new Map())
  const notes = shallowRef<ReadonlyMap<string, Note>>(new Map())
  const focus = shallowRef<ReadonlyMap<string, FocusEntry>>(new Map())
  /** Ticks, notes and focus together. The keys start with the name of the map. */
  const shared = computed<ReadonlyMap<string, SharedEntry>>(() => {
    const all = { progress: entries.value, notes: notes.value, focus: focus.value }
    return new Map(
      Object.entries(all).flatMap(([map, values]) =>
        [...values].map(([key, value]): [string, SharedEntry] => [`${map}/${key}`, value]),
      ),
    )
  })
  const enabledPacks = shallowRef<Pack[]>([])
  const lastChange = shallowRef<LastChange | null>(null)
  /** Changes by others that no message has told yet. */
  const incoming = shallowRef<Incoming>(new Map())
  /** Null while live sync is off. */
  const liveStatus = shallowRef<LiveStatus | null>(null)

  async function open(spaceId: string, persist: typeof persistLocally = persistLocally) {
    close()
    const opened = new Y.Doc()
    doc = opened
    openId.value = spaceId
    mirror(opened)
    // Storage can also hang without an error. Say so, but carry on if it still answers.
    slowTimer = setTimeout(() => (status.value = 'slow'), SLOW_AFTER_MS)
    const result = await load(opened, () => persist(opened, spaceId))
    // Another list may have been opened meanwhile.
    if (doc !== opened) return
    clearTimeout(slowTimer)
    if (result === 'missing' && spaces.find(spaceId)?.secret) status.value = 'waiting'
    else status.value = result
    const secret = secretOf(spaceId)
    if (canSync.value && secret) {
      const me = spaces.identity()
      startExchange(opened, connectTabs(spaceId), { spaceId, secret, me, onSaveError })
    }
  }

  function close() {
    clearTimeout(slowTimer)
    openId.value = null
    // Also ends saving and all connections: they listen to the document.
    doc?.destroy()
    doc = null
    status.value = 'loading'
    name.value = ''
    created.value = undefined
    entries.value = new Map()
    notes.value = new Map()
    focus.value = new Map()
    enabledPacks.value = []
    lastChange.value = null
    forgetIncoming()
  }

  function mirror(source: Y.Doc) {
    const { meta, packs } = spaceMaps(source)
    const whileOpen = (update: () => void) => () => {
      if (doc === source) update()
    }
    meta.observe(
      whileOpen(() => {
        name.value = readName(source)
        created.value = readCreated(source)
        if (status.value === 'waiting' && isInitialised(source)) void receive()
      }),
    )
    packs.observe(whileOpen(() => (enabledPacks.value = selectPacks(readPackIds(source)))))
    mirrorEntries(source, 'progress', entries, readProgress)
    mirrorEntries(source, 'notes', notes, readNotes)
    mirrorEntries(source, 'focus', focus, readFocus)
  }

  function mirrorEntries<T extends SharedEntry>(
    source: Y.Doc,
    map: EntryMap,
    target: ShallowRef<ReadonlyMap<string, T>>,
    read: (source: Y.Doc) => Map<string, T>,
  ) {
    entriesIn(source, map).observe(({ keysChanged }, transaction) => {
      if (doc !== source) return
      const before = shared.value
      target.value = read(source)
      const keys = [...keysChanged].map((key) => `${map}/${key}`)
      incoming.value = isFromOthers(transaction, spaces.identity())
        ? addIncoming(incoming.value, keys, before, shared.value)
        : withoutKeys(incoming.value, keys)
      if (lastChange.value && !isStillThere(source, lastChange.value)) forgetLastChange()
    })
  }

  const entriesIn = (source: Y.Doc, map: EntryMap) => spaceMaps(source)[map] as Y.Map<SharedEntry>

  /** The content of a list that was joined by invite has arrived. */
  async function receive() {
    const spaceId = openId.value
    status.value = 'ready'
    try {
      // Reads what is really stored, and only then forgets the invite.
      if (spaceId) await spaces.summarise(spaceId)
    } catch (error) {
      onSaveError(error)
    }
  }

  async function load(source: Y.Doc, persist: () => Promise<void>): Promise<Status> {
    try {
      await persist()
    } catch (error) {
      console.error('Local storage is not available', error)
      return 'storage-error'
    }
    // Never fill an empty document with defaults: they could later overwrite the real list.
    if (!isInitialised(source)) return 'missing'
    return needsNewerApp(source) ? 'needs-update' : 'ready'
  }

  /** Saving starts synchronously and throws if the browser has closed the database meanwhile. */
  function save(edit: (source: Y.Doc) => void): boolean {
    if (!doc || status.value !== 'ready') return false
    try {
      edit(doc)
      return true
    } catch (error) {
      onSaveError(error)
      return false
    }
  }

  function onSaveError(error: unknown) {
    console.error('Could not save', error)
    status.value = 'save-error'
  }

  /** Its content is known, even if it can't be changed. */
  const isLoaded = computed(() => !['loading', 'slow', 'waiting'].includes(status.value))

  const canSync = computed(() => status.value === 'ready' || status.value === 'waiting')

  function secretOf(spaceId: string): string | undefined {
    return (doc && readSecret(doc)) ?? spaces.find(spaceId)?.secret
  }

  // Also reacts to the switch in the share dialog, in this tab or another one.
  watch(
    () => (canSync.value && openId.value && spaces.isLive(openId.value) ? openId.value : null),
    (spaceId, _previous, onCleanup) => {
      liveStatus.value = null
      const secret = spaceId && secretOf(spaceId)
      if (!doc || !secret) return
      const stop = keepConnected(doc, {
        spaceId,
        secret,
        me: spaces.identity(),
        onStatus: (current) => (liveStatus.value = current),
        onSynced: () => spaces.setSynced(spaceId),
        onSaveError,
      })
      onCleanup(stop)
    },
    { flush: 'sync' },
  )

  function entry(packId: string, itemId: string): ProgressEntry | undefined {
    return entries.value.get(progressKey(packId, itemId))
  }

  /** Who does something, and when. */
  const moment = () => ({ ...localMoment(), by: spaces.nickname ?? '' })

  function setDone(packId: string, itemId: string, done: boolean) {
    change('progress', progressKey(packId, itemId), { done, ...moment() })
  }

  /** Changes on which day a place was explored, but not who ticked it. */
  function setDate(packId: string, itemId: string, date: string) {
    const key = progressKey(packId, itemId)
    const known = entry(packId, itemId)
    // As it is in the document, so that what a newer app version has written stays.
    const stored = doc && spaceMaps(doc).progress.get(key)
    if (!stored || !known?.done || known.date === date) return
    const value = { ...stored, date, edited: moment() }
    // It belongs to the old day.
    delete value.time
    change('progress', key, value)
  }

  /** What was written last about the focus on this item or region. */
  function focusOf(packId: string, subjectId: string): FocusEntry | undefined {
    return focus.value.get(progressKey(packId, subjectId))
  }

  function setFocus(packId: string, subjectId: string, on: boolean) {
    change('focus', progressKey(packId, subjectId), { on, ...moment() })
  }

  /** Replaces an entry so that it can be undone. Without a value, it is deleted. */
  function change(map: EntryMap, key: string, value?: SharedEntry) {
    if (status.value !== 'ready') return
    let previous: SharedEntry | undefined
    const saved = save((source) => {
      // As it is in the document: a newer app version may have written more than this one reads.
      const stored = entriesIn(source, map).get(key)
      previous = stored instanceof Y.AbstractType ? undefined : stored
      write(source, map, key, value)
    })
    lastChange.value = saved ? { map, key, value, previous } : null
  }

  function write(source: Y.Doc, map: EntryMap, key: string, value: SharedEntry | undefined) {
    if (value) entriesIn(source, map).set(key, value)
    else entriesIn(source, map).delete(key)
  }

  const notesBySubject = computed(() => {
    const result = new Map<string, [id: string, Note][]>()
    for (const entry of notes.value) {
      const key = progressKey(entry[1].pack, entry[1].subject)
      const others = result.get(key)
      if (others) others.push(entry)
      else result.set(key, [entry])
    }
    return result
  })

  /** All notes about an item or region, with their IDs. */
  function notesAbout(packId: string, subjectId: string): [id: string, Note][] {
    return notesBySubject.value.get(progressKey(packId, subjectId)) ?? []
  }

  /** Returns the ID of the new note, or null if it could not be saved. */
  function addNote({ pack, subject, topic, text }: NoteDraft): string | null {
    const value = {
      pack,
      subject,
      topic: cleanText(topic, MAX_TOPIC),
      text: cleanLines(text, MAX_NOTE),
      ...moment(),
    }
    const id = uuid()
    return save((source) => write(source, 'notes', id, value)) ? id : null
  }

  /**
   * Changes the text, but neither author nor date. `base` is the note as it was when editing began: if
   * someone else has deleted it meanwhile, it comes back.
   */
  function editNote(id: string, base: Note, text: string): boolean {
    return save((source) => {
      // As it is in the document, for the same reason as above.
      const stored = spaceMaps(source).notes.get(id)
      const note = stored && readNote(stored) ? stored : base
      const value = { ...note, text: cleanLines(text, MAX_NOTE), edited: moment() }
      write(source, 'notes', id, value)
    })
  }

  function deleteNote(id: string) {
    if (notes.value.has(id)) change('notes', id)
  }

  /**
   * False once someone else has changed the same: that must not be undone. Yjs returns the very object
   * that was set, so an equal entry of someone else is another one.
   */
  function isStillThere(source: Y.Doc, { map, key, value }: LastChange): boolean {
    return entriesIn(source, map).get(key) === value
  }

  /** Restores exactly what was there before the last change, including its date. */
  function undo() {
    if (status.value !== 'ready' || !lastChange.value) return
    const { map, key, previous } = lastChange.value
    save((source) => write(source, map, key, previous))
    forgetLastChange()
  }

  function forgetLastChange() {
    lastChange.value = null
  }

  function forgetIncoming(keys: Iterable<string> = incoming.value.keys()) {
    if (incoming.value.size) incoming.value = withoutKeys(incoming.value, keys)
  }

  const isExplored = (packId: string, itemId: string) => entry(packId, itemId)?.done ?? false

  function count(pack: Pack, items?: PackItem[]) {
    return countPack(pack, isExplored, items)
  }

  const overall = computed(() => countPacks(enabledPacks.value, isExplored))

  return {
    openId,
    status,
    isLoaded,
    liveStatus,
    name,
    created,
    entries,
    notes,
    focus,
    shared,
    enabledPacks,
    lastChange,
    incoming,
    overall,
    open,
    close,
    entry,
    setDone,
    setDate,
    focusOf,
    setFocus,
    notesAbout,
    addNote,
    editNote,
    deleteNote,
    undo,
    forgetLastChange,
    forgetIncoming,
    count,
  }
})
