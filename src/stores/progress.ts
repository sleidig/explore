import { computed, ref, shallowRef, watch } from 'vue'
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
  isInitialised,
  needsNewerApp,
  progressKey,
  readName,
  readPackIds,
  readProgress,
  spaceMaps,
  type ProgressEntry,
} from '@/sync/space'
import { connectTabs } from '@/sync/tabs'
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

/** The latest tick or untick, with what is needed to undo it. */
export interface Change {
  packId: string
  itemId: string
  value: ProgressEntry
  previous: ProgressEntry | undefined
}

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
  const entries = shallowRef<ReadonlyMap<string, ProgressEntry>>(new Map())
  const enabledPacks = shallowRef<Pack[]>([])
  const lastChange = shallowRef<Change | null>(null)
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
    entries.value = new Map()
    enabledPacks.value = []
    lastChange.value = null
    forgetIncoming()
  }

  function mirror(source: Y.Doc) {
    const { meta, packs, progress } = spaceMaps(source)
    const whileOpen = (update: () => void) => () => {
      if (doc === source) update()
    }
    meta.observe(
      whileOpen(() => {
        name.value = readName(source)
        if (status.value === 'waiting' && isInitialised(source)) void receive()
      }),
    )
    packs.observe(whileOpen(() => (enabledPacks.value = selectPacks(readPackIds(source)))))
    progress.observe(({ keysChanged }, transaction) => {
      if (doc !== source) return
      const before = entries.value
      entries.value = readProgress(source)
      incoming.value = isFromOthers(transaction, spaces.identity())
        ? addIncoming(incoming.value, keysChanged, before, entries.value)
        : withoutKeys(incoming.value, keysChanged)
      if (lastChange.value && !isStillThere(lastChange.value)) forgetLastChange()
    })
  }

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
  function save(edit: (progress: Y.Map<ProgressEntry>) => void): boolean {
    if (!doc) return false
    try {
      edit(spaceMaps(doc).progress)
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

  function setDone(packId: string, itemId: string, done: boolean) {
    if (status.value !== 'ready') return
    const key = progressKey(packId, itemId)
    const value = { done, ...localMoment(), by: spaces.nickname ?? '' }
    let previous: ProgressEntry | undefined
    const saved = save((progress) => {
      // As it is in the document: a newer app version may have written more than this one reads.
      const stored = progress.get(key)
      previous = stored instanceof Y.AbstractType ? undefined : stored
      progress.set(key, value)
    })
    lastChange.value = saved ? { packId, itemId, value, previous } : null
  }

  /** False once someone else has changed the same place: that must not be undone. */
  function isStillThere({ packId, itemId, value }: Change): boolean {
    // Yjs returns the very object that was set, so an equal entry of someone else is another one.
    return !!doc && spaceMaps(doc).progress.get(progressKey(packId, itemId)) === value
  }

  /** Restores exactly what was there before the last change, including its date. */
  function undo() {
    if (status.value !== 'ready' || !lastChange.value) return
    const { packId, itemId, previous } = lastChange.value
    const key = progressKey(packId, itemId)
    save((progress) => (previous ? progress.set(key, previous) : progress.delete(key)))
    forgetLastChange()
  }

  function forgetLastChange() {
    lastChange.value = null
  }

  function forgetIncoming() {
    if (incoming.value.size) incoming.value = new Map()
  }

  const isExplored = (packId: string, itemId: string) => entry(packId, itemId)?.done ?? false

  function count(pack: Pack, items?: PackItem[]) {
    return countPack(pack, isExplored, items)
  }

  const overall = computed(() => countPacks(enabledPacks.value, isExplored))

  return {
    openId,
    status,
    liveStatus,
    name,
    entries,
    enabledPacks,
    lastChange,
    incoming,
    overall,
    open,
    close,
    entry,
    setDone,
    undo,
    forgetLastChange,
    forgetIncoming,
    count,
  }
})
