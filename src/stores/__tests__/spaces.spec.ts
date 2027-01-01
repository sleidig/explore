import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import * as Y from 'yjs'
import { packs } from '@/packs'
import { ImportError, toFileText } from '@/sync/envelope'
import { SCHEMA_VERSION, spaceMaps } from '@/sync/space'
import { useSpacesStore } from '../spaces'

// Stands in for IndexedDB: one stored state per space. Every "device" has its own.
let stored = new Map<string, Uint8Array>()

vi.mock('@/sync/indexeddb', () => ({
  async persistLocally(doc: Y.Doc, id: string) {
    const device = stored
    const state = device.get(id)
    if (state) Y.applyUpdate(doc, state)
    doc.on('update', () => device.set(id, Y.encodeStateAsUpdate(doc)))
  },
  async deleteLocally(id: string) {
    stored.delete(id)
  },
}))

const packIds = packs.map((pack) => pack.id)
const [pack, otherPack] = [packs[0]!, packs[1]!]
const total = packs.reduce((sum, { items }) => sum + items.length, 0)

/** Runs a step as another person. Devices share nothing but what is passed on as text. */
function createDevice() {
  const own = new Map<string, Uint8Array>()
  let settings = '{}'
  return async function onDevice<T>(
    step: (spaces: ReturnType<typeof useSpacesStore>) => Promise<T>,
  ): Promise<T> {
    stored = own
    localStorage.setItem('explore:device', settings)
    setActivePinia(createPinia())
    try {
      return await step(useSpacesStore())
    } finally {
      settings = localStorage.getItem('explore:device')!
    }
  }
}

/** Changes a stored list like the app would, with a new session every time. */
function change(id: string, edit: (doc: Y.Doc) => void) {
  const doc = new Y.Doc()
  Y.applyUpdate(doc, stored.get(id)!)
  edit(doc)
  stored.set(id, Y.encodeStateAsUpdate(doc))
}

function tick(id: string, itemId: string, done = true, by = '') {
  change(id, (doc) => {
    spaceMaps(doc).progress.set(`${pack.id}/${itemId}`, { done, date: '2026-12-31', by })
  })
}

function content(id: string) {
  const doc = new Y.Doc()
  Y.applyUpdate(doc, stored.get(id)!)
  const { meta, packs: enabled, progress } = spaceMaps(doc)
  return { meta: meta.toJSON(), packs: enabled.toJSON(), progress: progress.toJSON() }
}

const items = pack.items.map((item) => item.id)
type Spaces = ReturnType<typeof useSpacesStore>
const exportText = async (spaces: Spaces, id: string) => toFileText(await spaces.exportSpace(id))

beforeEach(() => {
  localStorage.clear()
  stored = new Map()
  setActivePinia(createPinia())
})

describe('lists on this device', () => {
  it('creates lists with separate storage and secrets', async () => {
    const spaces = useSpacesStore()
    const a = await spaces.create({ name: ' First  ', packIds })
    const b = await spaces.create({ name: 'Second', packIds: [pack.id] })
    expect(spaces.all).toEqual([
      { id: a, name: 'First' },
      { id: b, name: 'Second' },
    ])
    expect([...stored.keys()]).toEqual([a, b])
    expect(content(a).meta.secret).toMatch(/^[\w-]{22}$/)
    expect(content(a).meta.secret).not.toBe(content(b).meta.secret)

    tick(b, items[0]!)
    expect(await spaces.summarise(a)).toMatchObject({ count: { done: 0, total } })
    expect(await spaces.summarise(b)).toMatchObject({
      status: 'ready',
      name: 'Second',
      packs: [pack],
      count: { done: 1, total: pack.items.length },
    })
  })

  it('remembers lists, the last opened one and the nickname', async () => {
    const spaces = useSpacesStore()
    const a = await spaces.create({ name: 'First', packIds })
    const b = await spaces.create({ name: 'Second', packIds })
    spaces.setLastOpened(a)
    expect(spaces.nickname).toBeNull()
    spaces.setNickname('')

    setActivePinia(createPinia())
    const reopened = useSpacesStore()
    expect(reopened.all.map(({ id }) => id)).toEqual([a, b])
    expect(reopened.lastOpened()).toBe(a)
    expect(reopened.nickname).toBe('')
  })

  it('never stores the secret outside of the document', async () => {
    const id = await useSpacesStore().create({ name: 'First', packIds })
    expect(localStorage.getItem('explore:device')).not.toContain(content(id).meta.secret)
  })

  it('follows changes from other tabs without losing them', async () => {
    const spaces = useSpacesStore()
    setActivePinia(createPinia())
    const otherTab = useSpacesStore()
    const a = await otherTab.create({ name: 'Other', packIds })
    const b = await spaces.create({ name: 'Mine', packIds })
    expect(spaces.all.map(({ id }) => id)).toEqual([a, b])

    window.dispatchEvent(new StorageEvent('storage', { key: 'explore:device' }))
    expect(otherTab.all.map(({ id }) => id)).toEqual([a, b])
  })

  it.each(['', 'nonsense', 'null', '[]', '{"spaces":[null,{"id":1}],"nickname":3}'])(
    'starts empty with unusable settings: %s',
    (text) => {
      vi.spyOn(console, 'error').mockImplementation(() => {})
      localStorage.setItem('explore:device', text)
      const spaces = useSpacesStore()
      expect(spaces.all).toEqual([])
      expect(spaces.nickname).toBeNull()
      expect(spaces.lastOpened()).toBeUndefined()
    },
  )

  it('edits name and packs, keeping ticks and packs that this version does not know', async () => {
    const spaces = useSpacesStore()
    const id = await spaces.create({ name: 'First', packIds })
    tick(id, items[0]!)
    change(id, (doc) => spaceMaps(doc).packs.set('from-the-future', true))

    await spaces.edit(id, { name: 'Renamed', packIds: [otherPack.id] })
    expect(spaces.all).toEqual([{ id, name: 'Renamed' }])
    expect(content(id).packs).toEqual({ [otherPack.id]: true, 'from-the-future': true })

    await spaces.edit(id, { name: 'Renamed', packIds })
    expect((await spaces.summarise(id)).count.done).toBe(1)
  })

  it('does not edit lists from a newer app version', async () => {
    const spaces = useSpacesStore()
    const id = await spaces.create({ name: 'First', packIds })
    change(id, (doc) => spaceMaps(doc).meta.set('schemaVersion', SCHEMA_VERSION + 1))
    await expect(spaces.edit(id, { name: 'X', packIds })).rejects.toThrow()
    expect(await spaces.summarise(id)).toMatchObject({ status: 'needs-update', name: 'First' })
  })

  it('deletes only the chosen list', async () => {
    const spaces = useSpacesStore()
    const a = await spaces.create({ name: 'First', packIds })
    const b = await spaces.create({ name: 'Second', packIds })
    spaces.setLastOpened(a)
    await spaces.remove(a)
    expect(spaces.all.map(({ id }) => id)).toEqual([b])
    expect([...stored.keys()]).toEqual([b])
    expect(spaces.lastOpened()).toBe(b)
  })

  it('reports lists whose data is gone, and restores them from a backup', async () => {
    const spaces = useSpacesStore()
    const id = await spaces.create({ name: 'First', packIds })
    tick(id, items[0]!)
    const backup = await exportText(spaces, id)
    stored.clear()
    expect(await spaces.summarise(id)).toMatchObject({ status: 'missing', name: 'First' })

    const preview = await spaces.previewImport(backup)
    expect(preview.kind).toBe('join')
    await spaces.applyImport(preview)
    expect(await spaces.summarise(id)).toMatchObject({ status: 'ready', count: { done: 1 } })
    expect(spaces.all).toHaveLength(1)
  })
})

describe('joining by invite', () => {
  /** An invite to a list on another device, together with a full export of it. */
  async function invited() {
    return createDevice()(async (spaces) => {
      const id = await spaces.create({ name: 'Ours', packIds })
      tick(id, items[0]!)
      return { id, invite: await spaces.inviteTo(id), file: await exportText(spaces, id) }
    })
  }

  it('waits for the content without making any up, also after a restart', async () => {
    const { id, invite } = await invited()
    await createDevice()(async (spaces) => {
      expect(await spaces.isKnown(invite)).toBe(false)
      spaces.join(invite)
      expect(stored.size).toBe(0)
      setActivePinia(createPinia())
      const reopened = useSpacesStore()
      expect(reopened.isLive(id)).toBe(true)
      expect(await reopened.summarise(id)).toMatchObject({ status: 'waiting', name: 'Ours' })
      expect(await reopened.isKnown(invite)).toBe(true)
      expect(stored.size).toBe(0)
    })
  })

  it('can be completed with a file, and forgets the secret then', async () => {
    const { id, invite, file } = await invited()
    await createDevice()(async (spaces) => {
      spaces.join(invite)
      const preview = await spaces.previewImport(file)
      expect(preview.kind).toBe('join')
      await spaces.applyImport(preview)
      expect(await spaces.summarise(id)).toMatchObject({ status: 'ready', count: { done: 1 } })
      expect(localStorage.getItem('explore:device')).not.toContain(invite.secret)
    })
  })

  it('refuses invites and files that do not fit a list with the same ID', async () => {
    const { invite, file } = await invited()
    const forged = { ...invite, secret: 'x'.repeat(22) }
    await createDevice()(async (spaces) => {
      spaces.join(forged)
      await expect(spaces.isKnown(invite)).rejects.toThrow(new ImportError('damaged'))
      await expect(spaces.previewImport(file)).rejects.toThrow(new ImportError('damaged'))
    })
    await createDevice()(async (spaces) => {
      await spaces.applyImport(await spaces.previewImport(file))
      expect(await spaces.isKnown(invite)).toBe(true)
      await expect(spaces.isKnown(forged)).rejects.toThrow(new ImportError('damaged'))
    })
  })
})

it('never turns on live sync by itself', async () => {
  const spaces = useSpacesStore()
  const id = await spaces.create({ name: 'First', packIds })
  await spaces.inviteTo(id)
  await spaces.exportSpace(id)
  expect(spaces.isLive(id)).toBe(false)
  spaces.setLive(id, true)
  await spaces.edit(id, { name: 'Renamed', packIds })
  expect(spaces.isLive(id)).toBe(true)
})

describe('import', () => {
  it('previews a new list without storing anything, and joins it unchanged', async () => {
    const [alice, bob] = [createDevice(), createDevice()]
    const { id, text, original } = await alice(async (spaces) => {
      const id = await spaces.create({ name: 'Ours', packIds })
      tick(id, items[0]!)
      return { id, text: await exportText(spaces, id), original: content(id) }
    })
    await bob(async (spaces) => {
      const preview = await spaces.previewImport(text)
      expect(preview).toMatchObject({ kind: 'join', name: 'Ours', count: { done: 1, total } })
      expect(stored.size).toBe(0)
      expect(spaces.all).toEqual([])

      await spaces.applyImport(preview)
      expect(spaces.all).toEqual([{ id, name: 'Ours' }])
      expect(content(id)).toEqual(original)
    })
  })

  it('counts what a merge adds, changes and unticks', async () => {
    const [alice, bob] = [createDevice(), createDevice()]
    const [a, b, c, d, e] = items as [string, string, string, string, string]
    const { id, invite } = await alice(async (spaces) => {
      const id = await spaces.create({ name: 'Ours', packIds: [pack.id] })
      for (const item of [a, b, c]) tick(id, item)
      return { id, invite: await exportText(spaces, id) }
    })
    const update = await bob(async (spaces) => {
      await spaces.applyImport(await spaces.previewImport(invite))
      tick(id, a, false)
      tick(id, b, true, 'Bob')
      tick(id, d)
      tick(id, e)
      tick(id, items[5]!, false) // was not ticked before either: not worth mentioning
      await spaces.edit(id, { name: 'Renamed', packIds: [pack.id, otherPack.id] })
      return exportText(spaces, id)
    })
    await alice(async (spaces) => {
      const before = content(id)
      const preview = await spaces.previewImport(update)
      expect(preview).toMatchObject({
        kind: 'merge',
        name: 'Ours',
        hasNews: true,
        ownHasMore: false,
        changes: {
          added: 2,
          changed: 1,
          unticked: 1,
          newName: 'Renamed',
          packsAdded: [otherPack.id],
          packsRemoved: [],
        },
      })
      expect(content(id)).toEqual(before)
      await spaces.applyImport(preview)
      expect(spaces.all).toEqual([{ id, name: 'Renamed' }])
    })
  })

  it('counts notes, also if nothing else has changed', async () => {
    const [alice, bob] = [createDevice(), createDevice()]
    const note = { pack: 'p', subject: 's', topic: 't', text: 'A', date: '2027-01-01', by: '' }
    const write = (id: string, noteId: string, text: string | null) =>
      change(id, (doc) => {
        const { notes } = spaceMaps(doc)
        if (text === null) notes.delete(noteId)
        else notes.set(noteId, { ...note, text })
      })
    const { id, invite } = await alice(async (spaces) => {
      const id = await spaces.create({ name: 'Ours', packIds: [pack.id] })
      for (const noteId of ['a', 'b', 'c']) write(id, noteId, 'A')
      expect(await spaces.summarise(id)).toMatchObject({ notes: 3 })
      return { id, invite: await exportText(spaces, id) }
    })
    const update = await bob(async (spaces) => {
      const preview = await spaces.previewImport(invite)
      expect(preview).toMatchObject({ kind: 'join', notes: 3 })
      await spaces.applyImport(preview)
      write(id, 'a', 'Changed')
      write(id, 'b', null)
      write(id, 'c', 'A') // the same again
      write(id, 'd', 'New')
      write(id, 'e', 'New')
      return exportText(spaces, id)
    })
    await alice(async (spaces) => {
      const counts = { notesAdded: 2, notesChanged: 1, notesDeleted: 1, added: 0 }
      const preview = await spaces.previewImport(update)
      expect(preview).toMatchObject({ hasNews: true, ownHasMore: false, changes: counts })
      write(id, 'f', 'Mine')
      expect(await spaces.previewImport(update)).toMatchObject({ hasNews: true, ownHasMore: true })
      await spaces.applyImport(preview)
      const again = await spaces.previewImport(update)
      expect(again).toMatchObject({ hasNews: false, ownHasMore: true })
    })
  })

  it('previews a change of what is being explored, also if nothing else has changed', async () => {
    const [alice, bob] = [createDevice(), createDevice()]
    const setFocus = (id: string, on: boolean, date = '2027-01-01') =>
      change(id, (doc) => spaceMaps(doc).focus.set('p/s', { on, date, by: '' }))
    const { id, invite } = await alice(async (spaces) => {
      const id = await spaces.create({ name: 'Ours', packIds: [pack.id] })
      return { id, invite: await exportText(spaces, id) }
    })
    const [started, same, ended] = await bob(async (spaces) => {
      await spaces.applyImport(await spaces.previewImport(invite))
      setFocus(id, true)
      const started = await exportText(spaces, id)
      setFocus(id, true)
      const same = await exportText(spaces, id)
      setFocus(id, false)
      return [started, same, await exportText(spaces, id)]
    })
    await alice(async (spaces) => {
      const preview = await spaces.previewImport(started!)
      const changes = { focusChanged: 1, added: 0, notesAdded: 0 }
      expect(preview).toMatchObject({ hasNews: true, ownHasMore: false, changes })
      await spaces.applyImport(preview)
      expect(await spaces.previewImport(invite)).toMatchObject({ hasNews: false, ownHasMore: true })
      expect(await spaces.previewImport(same!)).toMatchObject({ hasNews: false })
      expect(await spaces.previewImport(ended!)).toMatchObject({ hasNews: true, changes })
    })
  })

  it('ends up identical after exchanging files both ways, in either order', async () => {
    const [alice, bob] = [createDevice(), createDevice()]
    const { id, invite } = await alice(async (spaces) => {
      const id = await spaces.create({ name: 'Ours', packIds })
      return { id, invite: await exportText(spaces, id) }
    })
    const fromBob = await bob(async (spaces) => {
      await spaces.applyImport(await spaces.previewImport(invite))
      tick(id, items[0]!, true, 'Bob')
      tick(id, items[1]!, true, 'Bob')
      return exportText(spaces, id)
    })
    const fromAlice = await alice(async (spaces) => {
      tick(id, items[1]!, true, 'Alice') // conflict: one of them wins, the same on both devices
      tick(id, items[2]!, true, 'Alice')
      const text = await exportText(spaces, id)
      const preview = await spaces.previewImport(fromBob)
      expect(preview).toMatchObject({ kind: 'merge', ownHasMore: true })
      await spaces.applyImport(preview)
      return text
    })
    const result = await alice(async () => content(id))
    await bob(async (spaces) => {
      await spaces.applyImport(await spaces.previewImport(fromAlice))
      expect(content(id)).toEqual(result)
      expect(Object.keys(result.progress)).toHaveLength(3)

      const again = await spaces.previewImport(fromAlice)
      expect(again).toMatchObject({ kind: 'merge', hasNews: false, ownHasMore: true })
      await spaces.applyImport(again)
      expect(content(id)).toEqual(result)
    })
  })

  it('refuses a list with the same ID but another secret', async () => {
    const spaces = useSpacesStore()
    const id = await spaces.create({ name: 'Ours', packIds })
    const original = stored.get(id)!
    change(id, (doc) => spaceMaps(doc).meta.set('secret', 'x'.repeat(22)))
    const forged = await exportText(spaces, id)
    stored.set(id, original)
    await expect(spaces.previewImport(forged)).rejects.toThrow(new ImportError('damaged'))
  })
})
