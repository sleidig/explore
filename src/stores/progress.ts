import { ref, shallowRef } from 'vue'
import { defineStore } from 'pinia'
import * as Y from 'yjs'
import { packs } from '@/packs'
import type { Pack } from '@/packs/types'
import { persistLocally } from '@/sync/indexeddb'
import {
  initSpace,
  isInitialised,
  needsNewerApp,
  progressKey,
  spaceMaps,
  type ProgressEntry,
} from '@/sync/space'

export type Status = 'loading' | 'ready' | 'needs-update' | 'storage-error'

function today(): string {
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

export const useProgressStore = defineStore('progress', () => {
  // Deliberately not reactive: Vue must not proxy Yjs types. `entries` mirrors the document instead.
  const doc = new Y.Doc()
  const { progress } = spaceMaps(doc)

  const status = ref<Status>('loading')
  const entries = shallowRef<Record<string, ProgressEntry>>({})

  progress.observe(() => {
    entries.value = progress.toJSON()
  })

  async function load(persist: (doc: Y.Doc) => Promise<void> = (d) => persistLocally(d, 'local')) {
    try {
      await persist(doc)
    } catch (error) {
      console.error('Local storage is not available', error)
      status.value = 'storage-error'
      return
    }
    if (needsNewerApp(doc)) {
      status.value = 'needs-update'
      return
    }
    if (!isInitialised(doc)) {
      const packIds = packs.map((pack) => pack.id)
      initSpace(doc, 'My list', packIds, today())
    }
    status.value = 'ready'
  }

  function entry(packId: string, itemId: string): ProgressEntry | undefined {
    return entries.value[progressKey(packId, itemId)]
  }

  function setDone(packId: string, itemId: string, done: boolean) {
    if (status.value !== 'ready') return
    progress.set(progressKey(packId, itemId), { done, date: today(), by: '' })
  }

  /** Retired items count towards neither number. */
  function count(pack: Pack): { done: number; total: number } {
    const items = pack.items.filter((item) => !item.retired)
    const done = items.filter((item) => entry(pack.id, item.id)?.done).length
    return { done, total: items.length }
  }

  return { status, load, entry, setDone, count }
})
