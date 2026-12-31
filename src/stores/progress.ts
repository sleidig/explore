import { computed, ref, shallowRef } from 'vue'
import { defineStore } from 'pinia'
import * as Y from 'yjs'
import { today } from '@/format'
import { selectPacks } from '@/packs'
import { countPack, countPacks } from '@/packs/count'
import type { Pack, PackItem } from '@/packs/types'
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
import { useSpacesStore } from './spaces'

export type Status =
  'loading' | 'slow' | 'ready' | 'missing' | 'needs-update' | 'storage-error' | 'save-error'

/** The latest tick or untick, with what is needed to undo it. */
export interface Change {
  packId: string
  itemId: string
  done: boolean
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

  const status = ref<Status>('loading')
  const name = ref('')
  const entries = shallowRef<ReadonlyMap<string, ProgressEntry>>(new Map())
  const enabledPacks = shallowRef<Pack[]>([])
  const lastChange = shallowRef<Change | null>(null)

  async function open(spaceId: string, persist: typeof persistLocally = persistLocally) {
    close()
    const opened = new Y.Doc()
    doc = opened
    mirror(opened)
    // Storage can also hang without an error. Say so, but carry on if it still answers.
    slowTimer = setTimeout(() => (status.value = 'slow'), SLOW_AFTER_MS)
    const result = await load(opened, () => persist(opened, spaceId))
    // Another list may have been opened meanwhile.
    if (doc !== opened) return
    clearTimeout(slowTimer)
    status.value = result
  }

  function close() {
    clearTimeout(slowTimer)
    // Also ends saving, and later any other connection that listens to the document.
    doc?.destroy()
    doc = null
    status.value = 'loading'
    name.value = ''
    entries.value = new Map()
    enabledPacks.value = []
    lastChange.value = null
  }

  function mirror(source: Y.Doc) {
    const { meta, packs, progress } = spaceMaps(source)
    const whileOpen = (update: () => void) => () => {
      if (doc === source) update()
    }
    meta.observe(whileOpen(() => (name.value = readName(source))))
    packs.observe(whileOpen(() => (enabledPacks.value = selectPacks(readPackIds(source)))))
    progress.observe(whileOpen(() => (entries.value = readProgress(source))))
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
      console.error('Could not save', error)
      status.value = 'save-error'
      return false
    }
  }

  function entry(packId: string, itemId: string): ProgressEntry | undefined {
    return entries.value.get(progressKey(packId, itemId))
  }

  function setDone(packId: string, itemId: string, done: boolean) {
    if (status.value !== 'ready') return
    const previous = entry(packId, itemId)
    const value = { done, date: today(), by: spaces.nickname ?? '' }
    const saved = save((progress) => progress.set(progressKey(packId, itemId), value))
    lastChange.value = saved ? { packId, itemId, done, previous } : null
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

  const isExplored = (packId: string, itemId: string) => entry(packId, itemId)?.done ?? false

  function count(pack: Pack, items?: PackItem[]) {
    return countPack(pack, isExplored, items)
  }

  const overall = computed(() => countPacks(enabledPacks.value, isExplored))

  return {
    status,
    name,
    enabledPacks,
    lastChange,
    overall,
    open,
    close,
    entry,
    setDone,
    undo,
    forgetLastChange,
    count,
  }
})
