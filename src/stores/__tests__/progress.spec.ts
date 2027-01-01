import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import * as Y from 'yjs'
import { packs } from '@/packs'
import { initSpace, SCHEMA_VERSION, spaceMaps } from '@/sync/space'
import spaceV1 from '@/sync/__tests__/fixtures/space-v1.json'
import { useProgressStore } from '../progress'
import { useSpacesStore } from '../spaces'

const newSpace = async (doc: Y.Doc) => {
  const packIds = packs.map((pack) => pack.id)
  initSpace(doc, 'Test', packIds, '2020-01-01')
}

describe('progress store', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
  })

  it('ticks and unticks, keeping packs separate', async () => {
    const store = useProgressStore()
    await store.open('id', newSpace)

    // Alexanderplatz exists in both packs with the same item ID.
    store.setDone('berlin-ubahn', 'alexanderplatz', true)
    expect(store.entry('berlin-ubahn', 'alexanderplatz')?.done).toBe(true)
    expect(store.entry('berlin-sbahn', 'alexanderplatz')).toBeUndefined()

    store.setDone('berlin-ubahn', 'alexanderplatz', false)
    expect(store.entry('berlin-ubahn', 'alexanderplatz')?.done).toBe(false)
  })

  it('leaves retired items out of the count', async () => {
    const store = useProgressStore()
    await store.open('id', newSpace)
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
    await store.open('id', newSpace)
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
      await store.open('id', async (d) => {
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

    it('also restores what only other app versions understand', async () => {
      const { store, progress } = await openStore()
      const before = { done: true, date: '2020-05-17', time: '08:15:00', by: 'Alex', mood: 'great' }
      progress.set('test/old', before)
      store.setDone('test', 'old', false)
      store.undo()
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

    it('leaves alone what someone else has changed meanwhile, even to the same', async () => {
      const { store, progress } = await openStore()
      store.setDone('test', 'new', true)
      const mine = progress.get('test/new')!
      const other = new Y.Doc()
      Y.applyUpdate(other, Y.encodeStateAsUpdate(progress.doc!))
      spaceMaps(other).progress.set('test/unrelated', mine)
      Y.applyUpdate(progress.doc!, Y.encodeStateAsUpdate(other), 'peer')
      expect(store.lastChange).not.toBeNull()

      spaceMaps(other).progress.set('test/new', { ...mine })
      Y.applyUpdate(progress.doc!, Y.encodeStateAsUpdate(other), 'peer')
      expect(store.lastChange).toBeNull()
      store.undo()
      expect(store.entry('test', 'new')).toEqual(mine)
    })
  })

  describe('changing the date', () => {
    async function openStore() {
      const store = useProgressStore()
      let doc!: Y.Doc
      await store.open('id', async (d) => {
        doc = d
        initSpace(d, 'Test', [], '2020-01-01')
      })
      return { store, progress: spaceMaps(doc).progress }
    }
    const stored = { done: true, date: '2026-12-31', time: '08:15:00', by: 'Alex', mood: 'great' }

    it('keeps who ticked and what only other app versions understand, with undo', async () => {
      vi.useFakeTimers({ now: new Date(2027, 0, 2, 10) })
      try {
        useSpacesStore().setNickname('Kim')
        const { store, progress } = await openStore()
        progress.set('test/a', stored)
        store.setDate('test', 'a', '2019-07-03')
        const edited = { date: '2027-01-02', time: '10:00:00', by: 'Kim' }
        // Without the time, which belonged to the other day.
        expect(progress.get('test/a')).toStrictEqual({
          ...{ done: true, date: '2019-07-03', by: 'Alex', mood: 'great' },
          edited,
        })
        expect(store.entry('test', 'a')).toStrictEqual({
          ...{ done: true, date: '2019-07-03', by: 'Alex' },
          edited,
        })
        store.undo()
        expect(progress.get('test/a')).toStrictEqual(stored)
      } finally {
        vi.useRealTimers()
      }
    })

    it('does nothing for the same date, or for what is not ticked', async () => {
      const { store, progress } = await openStore()
      progress.set('test/a', stored)
      progress.set('test/b', { ...stored, done: false })
      store.setDate('test', 'a', stored.date)
      store.setDate('test', 'b', '2019-07-03')
      store.setDate('test', 'c', '2019-07-03')
      expect(progress.get('test/a')).toBe(stored)
      expect(progress.get('test/b')?.done).toBe(false)
      expect(progress.has('test/c')).toBe(false)
      expect(store.lastChange).toBeNull()
    })

    it('is forgotten when unticking and ticking again', async () => {
      const { store, progress } = await openStore()
      store.setDone('test', 'a', true)
      store.setDate('test', 'a', '2019-07-03')
      store.setDone('test', 'a', false)
      expect(progress.get('test/a')).not.toHaveProperty('edited')
      store.setDone('test', 'a', true)
      expect(progress.get('test/a')).not.toHaveProperty('edited')
      expect(store.entry('test', 'a')?.date).not.toBe('2019-07-03')
    })
  })

  describe('notes', () => {
    const draft = { pack: 'test', subject: 'x', topic: 'food', text: ' Soup\n\nGood! ' }
    async function openStore() {
      useSpacesStore().setNickname('Alex')
      const store = useProgressStore()
      let doc!: Y.Doc
      await store.open('id', async (d) => {
        doc = d
        initSpace(d, 'Test', [], '2020-01-01')
      })
      return { store, notes: spaceMaps(doc).notes }
    }

    it('are added with author and date, and keep them when edited by someone else', async () => {
      vi.useFakeTimers({ now: new Date(2027, 0, 1, 9, 5, 7) })
      try {
        const { store } = await openStore()
        const id = store.addNote(draft)!
        const note = { ...draft, text: 'Soup\n\nGood!', date: '2027-01-01', time: '09:05:07' }
        expect(store.notesAbout('test', 'x')).toEqual([[id, { ...note, by: 'Alex' }]])
        expect(store.notesAbout('test', 'y')).toEqual([])

        vi.setSystemTime(new Date(2027, 0, 2, 10))
        useSpacesStore().setNickname('Kim')
        expect(store.editNote(id, store.notes.get(id)!, 'Stew')).toBe(true)
        const edited = { date: '2027-01-02', time: '10:00:00', by: 'Kim' }
        expect(store.notes.get(id)).toEqual({ ...note, text: 'Stew', by: 'Alex', edited })
      } finally {
        vi.useRealTimers()
      }
    })

    it('keep what only other app versions understand, and come back with undo', async () => {
      const { store, notes } = await openStore()
      const id = store.addNote(draft)!
      const extended = { ...notes.get(id)!, mood: 'great' }
      notes.set(id, extended)
      store.editNote(id, store.notes.get(id)!, 'Stew')
      expect(notes.get(id)).toMatchObject({ text: 'Stew', mood: 'great' })

      const before = notes.get(id)
      store.deleteNote(id)
      expect(store.notes.size).toBe(0)
      store.undo()
      expect(notes.get(id)).toEqual(before)
      expect(store.lastChange).toBeNull()
    })

    it('come back if someone saves a note that was deleted meanwhile', async () => {
      const { store } = await openStore()
      const id = store.addNote(draft)!
      const base = store.notes.get(id)!
      store.deleteNote(id)
      expect(store.editNote(id, base, 'Stew')).toBe(true)
      expect(store.notes.get(id)).toMatchObject({ text: 'Stew', date: base.date, by: 'Alex' })
      // Nothing is left to undo.
      expect(store.lastChange).toBeNull()
    })

    it('are not saved into a list that is not ready', async () => {
      const store = useProgressStore()
      await store.open('id', async () => {})
      expect(store.addNote(draft)).toBeNull()
      expect(store.editNote('a', { ...draft, date: '2027-01-01', by: '' }, 'x')).toBe(false)
      expect(store.notes.size).toBe(0)
    })

    it('are forgotten when closing the list', async () => {
      const { store } = await openStore()
      store.addNote(draft)
      store.close()
      expect(store.notes.size).toBe(0)
    })
  })

  it('sets and ends the focus without touching ticks, with undo', async () => {
    const store = useProgressStore()
    await store.open('id', newSpace)
    store.setDone('test', 'x', true)
    store.setFocus('test', 'x', true)
    store.setFocus('test', 'y', true)
    store.setDone('test', 'x', false)
    expect(store.focusOf('test', 'x')).toMatchObject({ on: true, by: '' })
    expect(store.focusOf('test', 'y')?.on).toBe(true)
    store.undo()

    const since = store.focusOf('test', 'x')
    store.setFocus('test', 'x', false)
    expect(store.focusOf('test', 'x')?.on).toBe(false)
    store.undo()
    expect(store.focusOf('test', 'x')).toEqual(since)
    expect(store.entry('test', 'x')?.done).toBe(true)
    store.close()
    expect(store.focus.size).toBe(0)
  })

  it('opens data saved with schema version 1', async () => {
    const store = useProgressStore()
    await store.open('id', async (doc) => Y.applyUpdate(doc, Buffer.from(spaceV1.update, 'base64')))
    expect(store.status).toBe('ready')
    expect(store.entry('berlin-ubahn', 'alexanderplatz')).toEqual({
      done: true,
      date: '2026-12-31',
      by: '',
    })
    expect(store.entry('berlin-sbahn', 'wannsee')?.done).toBe(false)
  })

  it('skips malformed data', async () => {
    const store = useProgressStore()
    await store.open('id', async (doc) => {
      await newSpace(doc)
      spaceMaps(doc).meta.set('name', 42)
      const progress = doc.getMap<unknown>('progress')
      progress.set('test/text', 'done')
      progress.set('test/null', null)
      progress.set('test/nested', new Y.Map([['done', true]]))
      progress.set('test/date', { done: true, date: { year: 2026 }, by: '' })
      progress.set('test/by', { done: true, date: '2026-12-31', by: ['x'] })
      progress.set('test/long', { done: true, date: '2026-12-31', by: `a\n${'b'.repeat(500)}` })
      progress.set('__proto__', { done: true, date: '2026-12-31', by: '' })
    })
    expect(store.status).toBe('ready')
    expect(store.name).toBe('Unnamed list')
    for (const id of ['text', 'null', 'nested', 'date', 'constructor']) {
      expect(store.entry('test', id), `${id}`).toBeUndefined()
    }
    expect(store.entry('test', 'by')?.by).toBe('')
    expect(store.entry('test', 'long')?.by).toBe(`a ${'b'.repeat(28)}`)
  })

  it('writes the local day and time', async () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 31, 9, 5, 7) })
    try {
      const store = useProgressStore()
      await store.open('id', newSpace)
      store.setDone('test', 'a', true)
      const expected = { done: true, date: '2026-12-31', time: '09:05:07', by: '' }
      expect(store.entry('test', 'a')).toEqual(expected)
    } finally {
      vi.useRealTimers()
    }
  })

  it('writes the nickname of this device', async () => {
    useSpacesStore().setNickname('  Alex ')
    const store = useProgressStore()
    await store.open('id', newSpace)
    store.setDone('test', 'a', true)
    expect(store.entry('test', 'a')?.by).toBe('Alex')
  })

  it('never fills an empty document with defaults', async () => {
    const store = useProgressStore()
    let doc!: Y.Doc
    await store.open('id', async (d) => void (doc = d))
    expect(store.status).toBe('missing')
    store.setDone('test', 'a', true)
    expect(Y.encodeStateVector(doc)).toEqual(Y.encodeStateVector(new Y.Doc()))
  })

  describe('opening another list', () => {
    it('ends all connections with the previous one', async () => {
      const store = useProgressStore()
      let first!: Y.Doc
      let destroyed = false
      await store.open('first', async (doc) => {
        first = doc
        doc.on('destroy', () => (destroyed = true))
        await newSpace(doc)
      })
      store.setDone('test', 'a', true)

      await store.open('second', newSpace)
      expect(destroyed).toBe(true)
      expect(store.entry('test', 'a')).toBeUndefined()
      expect(store.lastChange).toBeNull()

      store.setDone('test', 'b', true)
      expect(spaceMaps(first).progress.has('test/b')).toBe(false)
      spaceMaps(first).progress.set('test/c', { done: true, date: '2026-12-31', by: '' })
      spaceMaps(first).meta.set('name', 'First')
      expect(store.entry('test', 'c')).toBeUndefined()
      expect(store.entry('test', 'b')?.done).toBe(true)
      expect(store.name).toBe('Test')
    })

    it('ignores a previous one that finishes loading later', async () => {
      const store = useProgressStore()
      let answer = () => {}
      const slow = store.open('first', async () => {
        await new Promise<void>((resolve) => (answer = resolve))
        throw new Error('blocked')
      })
      await store.open('second', newSpace)
      vi.spyOn(console, 'error').mockImplementation(() => {})
      answer()
      await slow
      expect(store.status).toBe('ready')
    })
  })

  it('does not edit data saved by a newer app version', async () => {
    const store = useProgressStore()
    await store.open('id', async (doc) => {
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
    await store.open('id', () => Promise.reject(new Error('blocked')))
    expect(store.status).toBe('storage-error')
  })

  it('says so when storage does not answer, and still opens if it does later', async () => {
    vi.useFakeTimers()
    try {
      const store = useProgressStore()
      let answer = () => {}
      const loading = store.open('id', async (doc) => {
        await new Promise<void>((resolve) => (answer = resolve))
        await newSpace(doc)
      })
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
    await store.open('id', async (doc) => {
      await newSpace(doc)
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
