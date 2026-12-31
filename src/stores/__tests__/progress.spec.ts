import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import * as Y from 'yjs'
import { packs } from '@/packs'
import { initSpace, SCHEMA_VERSION, spaceMaps } from '@/sync/space'
import spaceV1 from '@/sync/__tests__/fixtures/space-v1.json'
import { useProgressStore } from '../progress'

const nothingStored = async () => {}

describe('progress store', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('ticks and unticks, keeping packs separate', async () => {
    const store = useProgressStore()
    await store.load(nothingStored)

    // Alexanderplatz exists in both packs with the same item ID.
    store.setDone('berlin-ubahn', 'alexanderplatz', true)
    expect(store.entry('berlin-ubahn', 'alexanderplatz')?.done).toBe(true)
    expect(store.entry('berlin-sbahn', 'alexanderplatz')).toBeUndefined()

    store.setDone('berlin-ubahn', 'alexanderplatz', false)
    expect(store.entry('berlin-ubahn', 'alexanderplatz')?.done).toBe(false)
  })

  it('leaves retired items out of the count', async () => {
    const store = useProgressStore()
    await store.load(nothingStored)
    const pack = {
      ...packs[0]!,
      id: 'test',
      items: [
        { id: 'open', name: 'Open' },
        { id: 'closed', name: 'Closed', retired: true },
      ],
    }
    store.setDone('test', 'open', true)
    store.setDone('test', 'closed', true)
    expect(store.count(pack)).toEqual({ done: 1, total: 1 })
  })

  it('opens data saved with schema version 1', async () => {
    const store = useProgressStore()
    await store.load(async (doc) => Y.applyUpdate(doc, Buffer.from(spaceV1.update, 'base64')))
    expect(store.status).toBe('ready')
    expect(store.entry('berlin-ubahn', 'alexanderplatz')).toEqual({
      done: true,
      date: '2026-12-31',
      by: '',
    })
    expect(store.entry('berlin-sbahn', 'wannsee')?.done).toBe(false)
  })

  it('does not edit data saved by a newer app version', async () => {
    const store = useProgressStore()
    await store.load(async (doc) => {
      initSpace(doc, 'Future', [], '2030-01-01')
      spaceMaps(doc).meta.set('schemaVersion', SCHEMA_VERSION + 1)
    })
    expect(store.status).toBe('needs-update')
    store.setDone('berlin-ubahn', 'alexanderplatz', true)
    expect(store.entry('berlin-ubahn', 'alexanderplatz')).toBeUndefined()
  })

  it('reports blocked storage', async () => {
    const store = useProgressStore()
    await store.load(() => Promise.reject(new Error('blocked')))
    expect(store.status).toBe('storage-error')
  })
})
