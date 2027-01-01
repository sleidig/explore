import { computed, shallowRef } from 'vue'
import { defineStore } from 'pinia'
import * as Y from 'yjs'
import { forgetDrafts } from '@/drafts'
import { today } from '@/format'
import { packs, selectPacks } from '@/packs'
import { countPacks, type Count } from '@/packs/count'
import type { Pack } from '@/packs/types'
import { compare, hasChanges, isSameSpace, merged, type Changes } from '@/sync/compare'
import { ImportError, readImport, readSecret, toEnvelope, type Envelope } from '@/sync/envelope'
import type { Identity } from '@/sync/exchange'
import { deleteLocally, persistLocally } from '@/sync/indexeddb'
import type { Invite } from '@/sync/invite'
import {
  cleanText,
  initSpace,
  isInitialised,
  MAX_LIST_NAME,
  MAX_NICKNAME,
  needsNewerApp,
  progressKey,
  readName,
  readNotes,
  readPackIds,
  readProgress,
  spaceMaps,
} from '@/sync/space'
import { tellTabs } from '@/sync/tabs'
import { uuid } from '@/sync/uuid'

const STORAGE_KEY = 'explore:device'

/** The list itself lives in its document. The name here is a copy, to show it before loading. */
export interface Space {
  id: string
  name: string
  /** Live sync with other devices. Not set: never asked for, so this list must not connect. */
  live?: boolean
  /** When the last exchange with another device ended, as an ISO timestamp. */
  lastSynced?: string
  /** Only after joining by invite, until the content has arrived. Then the document has it. */
  secret?: string
}

/** What only this device knows. */
interface Device {
  /** Random. Others on a list use it to tell devices from tabs. */
  id: string | null
  spaces: Space[]
  lastOpened: string | null
  /** null: never asked. '': prefers not to say. */
  nickname: string | null
}

export interface ListSettings {
  name: string
  packIds: string[]
}

export interface Summary {
  status: 'ready' | 'needs-update' | 'missing' | 'waiting'
  name: string
  packs: Pack[]
  count: Count
  notes: number
}

/** What an import would do. Nothing has been stored yet. */
export type ImportPreview = {
  spaceId: string
  name: string
  update: Uint8Array
} & (
  | { kind: 'join'; packs: Pack[]; count: Count; notes: number }
  | { kind: 'merge'; changes: Changes; hasNews: boolean; ownHasMore: boolean }
)

function readDevice(): Device {
  const device: Device = { id: null, spaces: [], lastOpened: null, nickname: null }
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Partial<Device> | null
    if (Array.isArray(stored?.spaces)) {
      device.spaces = stored.spaces.filter((space) => typeof space?.id === 'string')
    }
    if (typeof stored?.id === 'string') device.id = stored.id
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

  function find(spaceId: string): Space | undefined {
    return all.value.find(({ id }) => id === spaceId)
  }

  function has(spaceId: string): boolean {
    return find(spaceId) !== undefined
  }

  function updateSpace(id: string, change: Partial<Space>) {
    updateDevice(({ spaces }) => ({
      spaces: spaces.map((space) => (space.id === id ? { ...space, ...change } : space)),
    }))
  }

  /** Adds the space to this device, or refreshes its cached name. Its content must be stored. */
  function register(id: string, name: string) {
    const known = find(id)
    if (!known) updateDevice(({ spaces }) => ({ spaces: [...spaces, { id, name }] }))
    else if (known.name !== name || known.secret) updateSpace(id, { name, secret: undefined })
  }

  const isLive = (id: string) => find(id)?.live ?? false

  function setLive(id: string, live: boolean) {
    updateSpace(id, { live })
  }

  function setSynced(id: string) {
    updateSpace(id, { lastSynced: new Date().toISOString() })
  }

  /** How this device introduces itself to others on a list. */
  function identity(): Identity {
    const id = device.value.id ?? uuid()
    if (!device.value.id) updateDevice(() => ({ id }))
    return { device: id, name: nickname.value ?? '' }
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
      tellTabs(doc, id, identity())
    })
  }

  /** Removes the list from this device only. */
  async function remove(id: string): Promise<void> {
    updateDevice(({ spaces }) => ({ spaces: spaces.filter((space) => space.id !== id) }))
    forgetDrafts(id)
    await deleteLocally(id)
  }

  async function summarise(id: string): Promise<Summary> {
    return withDoc(id, (doc) => {
      const initialised = isInitialised(doc)
      const known = find(id)
      if (initialised && known) register(id, readName(doc))
      const status = known?.secret ? 'waiting' : 'missing'
      return {
        status: !initialised ? status : needsNewerApp(doc) ? 'needs-update' : 'ready',
        name: initialised ? readName(doc) : (known?.name ?? ''),
        packs: selectPacks(readPackIds(doc)),
        count: countIn(doc),
        notes: readNotes(doc).size,
      }
    })
  }

  async function exportSpace(id: string): Promise<Envelope> {
    return withDoc(id, (doc) => {
      if (!isInitialised(doc)) throw new Error('This list is missing')
      return toEnvelope(doc)
    })
  }

  async function inviteTo(id: string): Promise<Invite> {
    return withDoc(id, (doc) => {
      const secret = readSecret(doc)
      if (!isInitialised(doc) || !secret) throw new Error('This list is missing')
      return { spaceId: id, secret, name: readName(doc) }
    })
  }

  /** True if this device has the list already. Throws an ImportError if the invite doesn't fit it. */
  async function isKnown({ spaceId, secret }: Invite): Promise<boolean> {
    const space = find(spaceId)
    if (!space) return false
    const own = await withDoc(spaceId, readSecret)
    // Known, but its data is gone: same as joining again.
    if (!own && !space.secret) return false
    if ((own ?? space.secret) !== secret) throw new ImportError('damaged')
    return true
  }

  /** Adds a list whose content will come from another device. */
  function join({ spaceId, secret, name }: Invite) {
    if (!has(spaceId)) register(spaceId, name)
    updateSpace(spaceId, { secret, live: true })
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
      notes: readNotes(incoming).size,
    })
    const known = find(spaceId)
    if (!known) return join()

    return withDoc(spaceId, (own) => {
      if (!isInitialised(own)) {
        if (known.secret && known.secret !== readSecret(incoming)) throw new ImportError('damaged')
        // Still waiting for its content, or that is gone: same as joining.
        return join()
      }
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
      tellTabs(doc, spaceId, identity())
    })
  }

  return {
    all,
    nickname,
    find,
    has,
    isLive,
    setLive,
    setSynced,
    identity,
    lastOpened,
    setLastOpened,
    setNickname,
    create,
    edit,
    remove,
    summarise,
    exportSpace,
    inviteTo,
    isKnown,
    join,
    previewImport,
    applyImport,
  }
})
