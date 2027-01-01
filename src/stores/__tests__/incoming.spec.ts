import { beforeEach, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import * as Y from 'yjs'
import { startExchange, type Transport, type TransportHandlers } from '@/sync/exchange'
import { initSpace, spaceMaps } from '@/sync/space'
import { useProgressStore } from '../progress'
import { useSpacesStore } from '../spaces'

const entry = (by: string) => ({ done: true, date: '2026-12-31', by })

/** Connects two documents directly, as if they were on the given devices. */
function connect(own: Y.Doc, ownDevice: string, other: Y.Doc, otherDevice: string) {
  const handlers: TransportHandlers[] = []
  const queue: (() => void)[] = []
  let isConnected = false
  const transport = (self: number): Transport => ({
    listen: (own) => void (handlers[self] = own),
    send: (_to, message) => {
      const deliver = () => handlers[1 - self]!.onMessage('peer', message)
      if (isConnected) deliver()
      else queue.push(deliver)
    },
    close: () => {},
  })
  const { meta } = spaceMaps(other)
  const common = { spaceId: String(meta.get('spaceId')), secret: String(meta.get('secret')) }
  startExchange(own, transport(0), { ...common, me: { device: ownDevice, name: '' } })
  startExchange(other, transport(1), { ...common, me: { device: otherDevice, name: '' } })
  for (const { onJoin } of handlers) onJoin('peer')
  for (const deliver of queue) deliver()
  isConnected = true
}

/** An open list, and a copy of it elsewhere that has one place more. */
async function setUp({ isEmpty = false } = {}) {
  const other = new Y.Doc()
  initSpace(other, 'Test', ['berlin-ubahn'], '2026-12-31')
  spaceMaps(other).progress.set('p/stored', entry('Alex'))
  const store = useProgressStore()
  let doc!: Y.Doc
  await store.open('id', async (opened) => {
    doc = opened
    if (!isEmpty) Y.applyUpdate(doc, Y.encodeStateAsUpdate(other))
  })
  spaceMaps(other).progress.set('p/new', entry('Alex'))
  return { store, doc, other, me: useSpacesStore().identity().device }
}

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
})

it('collects what someone else has changed, before and after connecting', async () => {
  const { store, doc, other, me } = await setUp()
  expect([...store.incoming.keys()]).toEqual([])
  connect(doc, me, other, 'other')
  expect([...store.incoming.keys()]).toEqual(['progress/p/new'])
  spaceMaps(other).progress.set('p/live', entry(''))
  expect([...store.incoming.keys()]).toEqual(['progress/p/new', 'progress/p/live'])
  store.forgetIncoming()
  expect(store.incoming.size).toBe(0)
})

it('ignores own changes, and takes back what they replace', async () => {
  const { store, doc, other, me } = await setUp()
  connect(doc, me, other, 'other')
  store.setDone('p', 'mine', true)
  store.undo()
  expect([...store.incoming.keys()]).toEqual(['progress/p/new'])
  store.setDone('p', 'new', false)
  expect(store.incoming.size).toBe(0)
})

it('ignores other tabs of this browser, also if they are connected like a device', async () => {
  const { store, doc, other, me } = await setUp()
  connect(doc, me, other, me)
  expect(store.entry('p', 'new')).toBeDefined()
  expect(store.incoming.size).toBe(0)
})

it('ignores the first content of a list, but not what follows', async () => {
  const { store, doc, other, me } = await setUp({ isEmpty: true })
  connect(doc, me, other, 'other')
  expect(store.entry('p', 'new')).toBeDefined()
  expect(store.incoming.size).toBe(0)
  spaceMaps(other).progress.set('p/live', entry('Alex'))
  expect([...store.incoming.keys()]).toEqual(['progress/p/live'])
})

it('forgets everything with the list', async () => {
  const { store, doc, other, me } = await setUp()
  connect(doc, me, other, 'other')
  store.close()
  expect(store.incoming.size).toBe(0)
})

it('treats notes and focus like ticks', async () => {
  const { store, doc, other, me } = await setUp()
  connect(doc, me, other, 'other')
  store.forgetIncoming()
  const note = { pack: 'p', subject: 's', topic: 't', text: 'Hi', date: '2026-12-31', by: 'Alex' }
  spaceMaps(other).notes.set('n', note)
  spaceMaps(other).focus.set('p/s', { on: true, date: '2026-12-31', by: 'Alex' })
  expect([...store.incoming.keys()]).toEqual(['notes/n', 'focus/p/s'])

  // Own changes replace them.
  store.editNote('n', note, 'Hello')
  store.setFocus('p', 's', false)
  store.addNote(note)
  expect(store.incoming.size).toBe(0)

  // Undo is over once someone else has changed the same.
  store.setFocus('p', 's', true)
  expect(store.lastChange?.key).toBe('p/s')
  spaceMaps(other).focus.set('p/s', { on: true, date: '2026-12-31', by: 'Alex' })
  expect(store.lastChange).toBeNull()
})
