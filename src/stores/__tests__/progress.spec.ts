import { beforeEach, describe, expect, it, vi } from 'vitest'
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

  it('counts groups and all enabled packs', async () => {
    const store = useProgressStore()
    await store.load(nothingStored)
    const [first, second] = packs
    const [item, other] = first!.items
    store.setDone(first!.id, item!.id, true)
    store.setDone(second!.id, second!.items[0]!.id, true)

    expect(store.count(first!, [item!, other!])).toEqual({ done: 1, total: 2 })
    expect(store.count(first!, [other!])).toEqual({ done: 0, total: 1 })
    expect(store.enabledPacks).toEqual(packs)
    const total = packs.reduce((sum, pack) => sum + pack.items.length, 0)
    expect(store.overall).toEqual({ done: 2, total })
  })

  describe('undo', () => {
    async function openStore() {
      const store = useProgressStore()
      let doc!: Y.Doc
      await store.load(async (d) => {
        doc = d
        initSpace(d, 'Test', [], '2020-01-01')
        spaceMaps(d).progress.set('test/old', { done: true, date: '2020-05-17', by: 'Alex' })
      })
      return { store, progress: spaceMaps(doc).progress }
    }

    it('restores the exact previous entry', async () => {
      const { store, progress } = await openStore()
      store.setDone('test', 'old', false)
      expect(store.entry('test', 'old')).toMatchObject({ done: false, by: '' })

      store.undo()
      const before = { done: true, date: '2020-05-17', by: 'Alex' }
      expect(store.entry('test', 'old')).toEqual(before)
      expect(progress.get('test/old')).toEqual(before)
    })

    it('removes the entry if there was none before', async () => {
      const { store, progress } = await openStore()
      store.setDone('test', 'new', true)
      store.undo()
      expect(store.entry('test', 'new')).toBeUndefined()
      expect(progress.has('test/new')).toBe(false)
    })

    it('only covers the latest change, once', async () => {
      const { store } = await openStore()
      store.setDone('test', 'a', true)
      store.setDone('test', 'b', true)
      store.undo()
      store.undo()
      expect(store.entry('test', 'a')?.done).toBe(true)
      expect(store.entry('test', 'b')).toBeUndefined()
    })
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
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const store = useProgressStore()
    await store.load(() => Promise.reject(new Error('blocked')))
    expect(store.status).toBe('storage-error')
  })
  it('reports data it cannot read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const store = useProgressStore()
    await store.load(async (doc) => {
      doc.getMap('packs').observe(() => {
        throw new Error('unexpected')
      })
    })
    expect(store.status).toBe('load-error')
  })

  it('says so when storage does not answer, and still opens if it does later', async () => {
    vi.useFakeTimers()
    try {
      const store = useProgressStore()
      let answer = () => {}
      const loading = store.load(() => new Promise((resolve) => (answer = resolve)))
      expect(store.status).toBe('loading')
      vi.advanceTimersByTime(10_000)
      expect(store.status).toBe('slow')
      answer()
      await loading
      expect(store.status).toBe('ready')
    } finally {
      vi.useRealTimers()
    }
  })

  it('reports a change that could not be saved', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const store = useProgressStore()
    let closed = false
    await store.load(async (doc) => {
      doc.on('update', () => {
        if (closed) throw new Error('database closed')
      })
    })
    closed = true
    store.setDone('berlin-ubahn', 'alexanderplatz', true)
    expect(store.status).toBe('save-error')
    expect(store.lastChange).toBeNull()
  })
})
