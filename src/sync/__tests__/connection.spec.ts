import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as Y from 'yjs'
import { BACKGROUND_MS, keepConnected, type LiveStatus } from '../connection'
import type { TransportHandlers } from '../exchange'
import { initSpace, SCHEMA_VERSION, spaceMaps } from '../space'

/** One entry per connection that was made: what the app sees, and how a test can act on it. */
interface Room {
  handlers: TransportHandlers
  reachable: boolean
  closed: boolean
  failPeer: () => void
}

let rooms: Room[]
let doc: Y.Doc
let status: LiveStatus | undefined
let synced: number
let onSynced: () => void
let hidden: boolean
let online: boolean
let stop: () => void

const room = () => rooms.at(-1)!
const openRooms = () => rooms.filter(({ closed }) => !closed).length

function start(loadPeers?: () => Promise<never>) {
  const { meta } = spaceMaps(doc)
  stop = keepConnected(doc, {
    spaceId: String(meta.get('spaceId')),
    secret: String(meta.get('secret')),
    me: { device: 'me', name: 'Me' },
    onStatus: (current) => (status = current),
    onSynced: () => onSynced(),
    onSaveError: () => {},
    loadPeers:
      loadPeers ??
      (async () => (_spaceId, _secret, failPeer) => {
        const created: Room = { handlers: null!, reachable: true, closed: false, failPeer }
        rooms.push(created)
        return {
          listen: (handlers) => void (created.handlers = handlers),
          send: () => {},
          isReachable: () => created.reachable,
          close: () => void (created.closed = true),
        }
      }),
  })
}

const seconds = (n: number) => vi.advanceTimersByTimeAsync(n * 1000)

function setHidden(value: boolean) {
  hidden = value
  document.dispatchEvent(new Event('visibilitychange'))
}

function setOnline(value: boolean) {
  online = value
  window.dispatchEvent(new Event(value ? 'online' : 'offline'))
}

/** Someone joins and has the same content already. */
function meet(id: string, hello: object = {}) {
  const { handlers } = room()
  const spaceId = spaceMaps(doc).meta.get('spaceId')
  const greeting = { schemaVersion: SCHEMA_VERSION, spaceId, device: id, name: id, ...hello }
  handlers.onJoin(id)
  handlers.onMessage(id, Uint8Array.of(0, ...new TextEncoder().encode(JSON.stringify(greeting))))
  handlers.onMessage(id, Uint8Array.of(2, ...Y.encodeStateAsUpdate(doc)))
}

beforeEach(async () => {
  vi.useFakeTimers()
  rooms = []
  status = undefined
  synced = 0
  onSynced = () => synced++
  hidden = false
  online = true
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden)
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online)
  doc = new Y.Doc()
  initSpace(doc, 'Test', [], '2026-12-31')
})

afterEach(() => {
  stop()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('status', () => {
  it('names the others, but not other tabs of this device', async () => {
    start()
    expect(status).toEqual({ state: 'connecting' })
    await seconds(2)
    expect(status).toEqual({ state: 'waiting' })

    meet('second-tab', { device: 'me', name: 'Me' })
    expect(status).toEqual({ state: 'waiting' })
    meet('Bob')
    expect(status).toEqual({ state: 'connected', names: ['Bob'], unnamed: 0 })
    expect(synced).toBe(1)
    meet('Bobs-second-tab', { device: 'Bob', name: 'Bob' })
    meet('Eve', { name: '' })
    expect(status).toEqual({ state: 'connected', names: ['Bob'], unnamed: 1 })

    synced = 0
    for (const id of ['Bobs-second-tab', 'Bob', 'Eve']) room().handlers.onLeave(id)
    expect(status).toEqual({ state: 'waiting' })
    expect(synced).toBeGreaterThan(0)
  })

  it.each([
    ['update-here', { schemaVersion: SCHEMA_VERSION + 1 }],
    ['update-there', { schemaVersion: SCHEMA_VERSION - 1 }],
    ['refused', { spaceId: 'other' }],
  ])('says %s', async (state, hello) => {
    start()
    await seconds(2)
    meet('Bob', hello)
    expect(status).toEqual({ state })
  })

  it('says for a while when someone is there but cannot be reached', async () => {
    start()
    await seconds(2)
    room().failPeer()
    expect(status).toEqual({ state: 'blocked' })
    meet('Bob')
    expect(status).toMatchObject({ state: 'connected' })
    room().handlers.onLeave('Bob')
    await seconds(150)
    expect(status).toEqual({ state: 'waiting' })
  })

  it('ignores failed attempts while connected, as they may be about someone who left', async () => {
    start()
    await seconds(2)
    meet('Bob')
    room().failPeer()
    room().handlers.onLeave('Bob')
    expect(status).toEqual({ state: 'waiting' })
  })

  it('says when no relay answers, and joins anew after a while', async () => {
    start()
    await seconds(0)
    room().reachable = false
    await seconds(6)
    expect(status).toEqual({ state: 'connecting' })
    await seconds(8)
    expect(status).toEqual({ state: 'unreachable' })
    room().reachable = true
    await seconds(2)
    expect(status).toEqual({ state: 'waiting' })

    room().reachable = false
    await seconds(5 * 60)
    expect(rooms).toHaveLength(2)
    expect(rooms[0]!.closed).toBe(true)
  })

  it('says when this browser cannot do it', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    start(() => Promise.reject(new Error('no WebRTC')))
    await seconds(10)
    expect(status).toEqual({ state: 'failed' })
  })
})

it('ends once, even if noting the time of the last sync ends it again', async () => {
  // This is what happens in the app: noting it changes the settings that also hold the switch.
  start()
  await seconds(2)
  meet('Bob')
  synced = 0
  onSynced = () => {
    synced++
    stop()
  }
  stop()
  expect(synced).toBe(1)
  expect(openRooms()).toBe(0)
  await seconds(60)
  expect(rooms).toHaveLength(1)
})

describe('on a phone', () => {
  it('stays connected for a while in the background, then stops until it is needed', async () => {
    start()
    await seconds(2)
    meet('Bob')
    setHidden(true)
    await seconds(BACKGROUND_MS / 1000 - 5)
    expect(openRooms()).toBe(1)
    await seconds(10)
    expect(openRooms()).toBe(0)
    await seconds(3600)
    expect(rooms).toHaveLength(1)

    setHidden(false)
    await seconds(0)
    expect(rooms).toHaveLength(2)
    expect(openRooms()).toBe(1)
  })

  it('keeps the connection when switching apps for a moment', async () => {
    start()
    await seconds(2)
    setHidden(true)
    await seconds(30)
    setHidden(false)
    await seconds(10)
    expect(rooms).toHaveLength(1)
  })

  it.each([true, false])('connects anew after sleeping (hidden: %s)', async (inBackground) => {
    start()
    await seconds(2)
    if (inBackground) setHidden(true)
    // While a device sleeps, time goes on, but no timer runs.
    vi.setSystemTime(Date.now() + 60_000)
    if (inBackground) setHidden(false)
    await seconds(3)
    expect(rooms).toHaveLength(2)
    expect(rooms[0]!.closed).toBe(true)
  })

  it('disconnects when offline and returns with the network', async () => {
    start()
    await seconds(2)
    setOnline(false)
    expect(status).toEqual({ state: 'offline' })
    expect(openRooms()).toBe(0)
    await seconds(60)
    expect(rooms).toHaveLength(1)
    setOnline(true)
    await seconds(2)
    expect(rooms).toHaveLength(2)
    expect(status).toEqual({ state: 'waiting' })
  })

  it('waits for the network when started offline', async () => {
    online = false
    start()
    await seconds(10)
    expect(rooms).toHaveLength(0)
    expect(status).toEqual({ state: 'offline' })
    setOnline(true)
    await seconds(0)
    expect(rooms).toHaveLength(1)
  })
})

describe('the end', () => {
  it.each(['stopping', 'closing the list'])('comes with %s, for good', async (how) => {
    start()
    await seconds(2)
    if (how === 'stopping') stop()
    else doc.destroy()
    expect(openRooms()).toBe(0)
    status = undefined
    setOnline(true)
    setHidden(false)
    await seconds(600)
    expect(rooms).toHaveLength(1)
    expect(status).toBeUndefined()
  })

  it('also prevents a connection that is still being prepared', async () => {
    start()
    stop()
    await seconds(10)
    expect(rooms).toHaveLength(0)
  })
})
