import { computed, shallowRef } from 'vue'
import { defineStore } from 'pinia'
import * as Y from 'yjs'
import { today } from '@/format'
import { packs, selectPacks } from '@/packs'
import { countPacks, type Count } from '@/packs/count'
import type { Pack } from '@/packs/types'
import { compare, hasChanges, isSameSpace, merged, type Changes } from '@/sync/compare'
import { ImportError, readImport, toEnvelope, type Envelope } from '@/sync/envelope'
import { deleteLocally, persistLocally } from '@/sync/indexeddb'
import {
  cleanText,
  initSpace,
  isInitialised,
  MAX_LIST_NAME,
  MAX_NICKNAME,
  needsNewerApp,
  progressKey,
  readName,
  readPackIds,
  readProgress,
  spaceMaps,
} from '@/sync/space'

const STORAGE_KEY = 'explore:device'

/**
 * What only this device knows. The lists themselves live in their documents: the names here are
 * copies, to show something before a document is loaded.
 */
interface Device {
  spaces: { id: string; name: string }[]
  lastOpened: string | null
  /** null: never asked. '': prefers not to say. */
  nickname: string | null
}

export interface ListSettings {
  name: string
  packIds: string[]
}

export interface Summary {
  status: 'ready' | 'needs-update' | 'missing'
  name: string
  packs: Pack[]
  count: Count
}

/** What an import would do. Nothing has been stored yet. */
export type ImportPreview = {
  spaceId: string
  name: string
  update: Uint8Array
} & (
  | { kind: 'join'; packs: Pack[]; count: Count }
  | { kind: 'merge'; changes: Changes; hasNews: boolean; ownHasMore: boolean }
)

function readDevice(): Device {
  const device: Device = { spaces: [], lastOpened: null, nickname: null }
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Partial<Device> | null
    if (Array.isArray(stored?.spaces)) {
      device.spaces = stored.spaces.filter((space) => typeof space?.id === 'string')
    }
    if (typeof stored?.lastOpened === 'string') device.lastOpened = stored.lastOpened
    if (typeof stored?.nickname === 'string') device.nickname = stored.nickname
  } catch (error) {
    console.error('Could not read the device settings', error)
  }
  return device
}

/** Opens the stored document of a space for a moment. Changes to it are saved. */
async function withDoc<T>(spaceId: string, use: (doc: Y.Doc) => T | Promise<T>): Promise<T> {
  const doc = new Y.Doc()
  await persistLocally(doc, spaceId)
  try {
    return await use(doc)
  } finally {
    doc.destroy()
  }
}

function countIn(doc: Y.Doc): Count {
  const progress = readProgress(doc)
  return countPacks(
    selectPacks(readPackIds(doc)),
    (packId, itemId) => progress.get(progressKey(packId, itemId))?.done ?? false,
  )
}

/** The lists on this device, and everything that is done with a list as a whole. */
export const useSpacesStore = defineStore('spaces', () => {
  const device = shallowRef(readDevice())
  const all = computed(() => device.value.spaces)
  const nickname = computed(() => device.value.nickname)

  // Other tabs change the same settings.
  window.addEventListener('storage', ({ key }) => {
    if (key === STORAGE_KEY || key === null) device.value = readDevice()
  })

  function updateDevice(change: (current: Device) => Partial<Device>) {
    const current = readDevice()
    const next = { ...current, ...change(current) }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    device.value = next
  }

  function has(spaceId: string): boolean {
    return all.value.some(({ id }) => id === spaceId)
  }

  /** Adds the space to this device, or refreshes its cached name. */
  function register(id: string, name: string) {
    if (all.value.some((space) => space.id === id && space.name === name)) return
    updateDevice(({ spaces }) => ({
      spaces: spaces.some((space) => space.id === id)
        ? spaces.map((space) => (space.id === id ? { id, name } : space))
        : [...spaces, { id, name }],
    }))
  }

  /** The list to show when the app starts. */
  function lastOpened(): string | undefined {
    const { spaces, lastOpened: id } = device.value
    return id !== null && has(id) ? id : spaces.length === 1 ? spaces[0]?.id : undefined
  }

  function setLastOpened(id: string) {
    if (device.value.lastOpened !== id) updateDevice(() => ({ lastOpened: id }))
  }

  function setNickname(value: string) {
    updateDevice(() => ({ nickname: cleanText(value, MAX_NICKNAME) }))
  }

  async function create({ name, packIds }: ListSettings): Promise<string> {
    const draft = new Y.Doc()
    const id = initSpace(draft, name, packIds, today())
    await withDoc(id, (doc) => Y.applyUpdate(doc, Y.encodeStateAsUpdate(draft)))
    register(id, readName(draft))
    return id
  }

  async function edit(id: string, { name, packIds }: ListSettings): Promise<void> {
    await withDoc(id, (doc) => {
      if (!isInitialised(doc) || needsNewerApp(doc)) throw new Error('This list cannot be edited')
      const maps = spaceMaps(doc)
      const newName = cleanText(name, MAX_LIST_NAME)
      doc.transact(() => {
        // Only real changes, so that saving doesn't overwrite someone else's at the next sync.
        if (newName !== readName(doc)) maps.meta.set('name', newName)
        // Packs that this app version doesn't know stay as they are.
        for (const { id: packId } of packs) {
          const enabled = packIds.includes(packId)
          if (enabled && !maps.packs.has(packId)) maps.packs.set(packId, true)
          if (!enabled && maps.packs.has(packId)) maps.packs.delete(packId)
        }
      })
      register(id, readName(doc))
    })
  }

  /** Removes the list from this device only. */
  async function remove(id: string): Promise<void> {
    updateDevice(({ spaces }) => ({ spaces: spaces.filter((space) => space.id !== id) }))
    await deleteLocally(id)
  }

  async function summarise(id: string): Promise<Summary> {
    return withDoc(id, (doc) => {
      const initialised = isInitialised(doc)
      const cachedName = all.value.find((space) => space.id === id)?.name ?? ''
      if (initialised && has(id)) register(id, readName(doc))
      return {
        status: !initialised ? 'missing' : needsNewerApp(doc) ? 'needs-update' : 'ready',
        name: initialised ? readName(doc) : cachedName,
        packs: selectPacks(readPackIds(doc)),
        count: countIn(doc),
      }
    })
  }

  async function exportSpace(id: string): Promise<Envelope> {
    return withDoc(id, (doc) => {
      if (!isInitialised(doc)) throw new Error('This list is missing')
      return toEnvelope(doc)
    })
  }

  /** Checks a file text or link and says what it would do. Throws an ImportError if it is unusable. */
  async function previewImport(text: string): Promise<ImportPreview> {
    const { spaceId, update, doc: incoming } = await readImport(text)
    const common = { spaceId, name: readName(incoming), update }
    const join = (): ImportPreview => ({
      ...common,
      kind: 'join',
      packs: selectPacks(readPackIds(incoming)),
      count: countIn(incoming),
    })
    if (!has(spaceId)) return join()

    return withDoc(spaceId, (own) => {
      // Known, but its data is gone: same as joining again.
      if (!isInitialised(own)) return join()
      if (needsNewerApp(own)) throw new ImportError('needs-update')
      if (!isSameSpace(own, incoming)) throw new ImportError('damaged')
      const result = merged(own, incoming)
      const changes = compare(own, result)
      return {
        ...common,
        kind: 'merge',
        name: readName(own),
        changes,
        hasNews: hasChanges(changes),
        ownHasMore: hasChanges(compare(incoming, result)),
      }
    })
  }

  /** Joins or merges what `previewImport` has checked. */
  async function applyImport({ spaceId, update }: ImportPreview): Promise<void> {
    await withDoc(spaceId, (doc) => {
      Y.applyUpdate(doc, update)
      register(spaceId, readName(doc))
    })
  }

  return {
    all,
    nickname,
    has,
    lastOpened,
    setLastOpened,
    setNickname,
    create,
    edit,
    remove,
    summarise,
    exportSpace,
    previewImport,
    applyImport,
  }
})
