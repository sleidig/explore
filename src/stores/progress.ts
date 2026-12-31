import { computed, ref, shallowRef } from 'vue'
import { defineStore } from 'pinia'
import * as Y from 'yjs'
import { packs } from '@/packs'
import type { Pack, PackItem } from '@/packs/types'
import { persistLocally } from '@/sync/indexeddb'
import {
  initSpace,
  isInitialised,
  needsNewerApp,
  progressKey,
  spaceMaps,
  type ProgressEntry,
} from '@/sync/space'

export type Status =
  'loading' | 'slow' | 'ready' | 'needs-update' | 'storage-error' | 'load-error' | 'save-error'

export interface Count {
  done: number
  total: number
}

/** The latest tick or untick, with what is needed to undo it. */
export interface Change {
  packId: string
  itemId: string
  done: boolean
  previous: ProgressEntry | undefined
}

const SLOW_AFTER_MS = 10_000

function today(): string {
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

export const useProgressStore = defineStore('progress', () => {
  // Deliberately not reactive: Vue must not proxy Yjs types. The refs below mirror the document instead.
  const doc = new Y.Doc()
  const { progress, packs: packMap } = spaceMaps(doc)

  const status = ref<Status>('loading')
  const entries = shallowRef<Record<string, ProgressEntry>>({})
  const enabledPacks = shallowRef<Pack[]>([])
  const lastChange = shallowRef<Change | null>(null)

  progress.observe(() => {
    entries.value = progress.toJSON()
  })
  packMap.observe(() => {
    enabledPacks.value = packs.filter((pack) => packMap.has(pack.id))
  })

  async function load(persist: (doc: Y.Doc) => Promise<void> = (d) => persistLocally(d, 'local')) {
    // Storage can also hang without an error. Say so, but carry on if it still answers.
    const slow = setTimeout(() => (status.value = 'slow'), SLOW_AFTER_MS)
    try {
      status.value = await open(persist)
    } catch (error) {
      console.error('Could not load the saved list', error)
      status.value = 'load-error'
    } finally {
      clearTimeout(slow)
    }
  }

  async function open(persist: (doc: Y.Doc) => Promise<void>): Promise<Status> {
    try {
      await persist(doc)
    } catch (error) {
      console.error('Local storage is not available', error)
      return 'storage-error'
    }
    if (needsNewerApp(doc)) return 'needs-update'
    if (!isInitialised(doc)) {
      const packIds = packs.map((pack) => pack.id)
      initSpace(doc, 'My list', packIds, today())
    }
    return 'ready'
  }

  /** Saving starts synchronously and throws if the browser has closed the database meanwhile. */
  function save(edit: () => void): boolean {
    try {
      edit()
      return true
    } catch (error) {
      console.error('Could not save', error)
      status.value = 'save-error'
      return false
    }
  }

  function entry(packId: string, itemId: string): ProgressEntry | undefined {
    return entries.value[progressKey(packId, itemId)]
  }

  function setDone(packId: string, itemId: string, done: boolean) {
    if (status.value !== 'ready') return
    const previous = entry(packId, itemId)
    const value = { done, date: today(), by: '' }
    const saved = save(() => progress.set(progressKey(packId, itemId), value))
    lastChange.value = saved ? { packId, itemId, done, previous } : null
  }

  /** Restores exactly what was there before the last change, including its date. */
  function undo() {
    if (status.value !== 'ready' || !lastChange.value) return
    const { packId, itemId, previous } = lastChange.value
    const key = progressKey(packId, itemId)
    save(() => (previous ? progress.set(key, previous) : progress.delete(key)))
    forgetLastChange()
  }

  function forgetLastChange() {
    lastChange.value = null
  }

  /** Counts all items of a pack, or only the given ones. Retired items count towards neither number. */
  function count(pack: Pack, items: PackItem[] = pack.items): Count {
    const current = items.filter((item) => !item.retired)
    const done = current.filter((item) => entry(pack.id, item.id)?.done).length
    return { done, total: current.length }
  }

  const overall = computed<Count>(() => {
    const counts = enabledPacks.value.map((pack) => count(pack))
    return {
      done: counts.reduce((sum, { done }) => sum + done, 0),
      total: counts.reduce((sum, { total }) => sum + total, 0),
    }
  })

  return {
    status,
    enabledPacks,
    lastChange,
    overall,
    load,
    entry,
    setDone,
    undo,
    forgetLastChange,
    count,
  }
})
