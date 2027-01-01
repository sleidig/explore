import { afterEach, describe, expect, it, vi } from 'vitest'
import * as Y from 'yjs'
import { MAX_UPDATE_BYTES } from '../envelope'
import { startExchange, type Peer, type Transport, type TransportHandlers } from '../exchange'
import { initSpace, SCHEMA_VERSION, spaceMaps } from '../space'

type Handlers = TransportHandlers
interface Sent {
  from: string
  to: string
  type: number
}

/** Stands in for WebRTC: delivers messages in order, but later, like a network. */
class Network {
  members = new Map<string, Handlers>()
  sent: Sent[] = []
  private links = new Set<string>()
  private queue: (() => void)[] = []

  transport(id: string): Transport & { closed: boolean } {
    const transport = {
      closed: false,
      listen: (handlers: Handlers) => void this.members.set(id, handlers),
      send: (to: string, message: Uint8Array) => {
        this.sent.push({ from: id, to, type: message?.[0] ?? -1 })
        this.later(id, to, () => this.members.get(to)?.onMessage(id, message))
      },
      close: () => {
        transport.closed = true
        this.members.delete(id)
        for (const other of this.members.keys()) this.disconnect(id, other)
      },
    }
    return transport
  }

  connect(a: string, b: string) {
    this.links.add(`${a}-${b}`).add(`${b}-${a}`)
    this.members.get(a)?.onJoin(b)
    this.members.get(b)?.onJoin(a)
    this.settle()
  }

  disconnect(a: string, b: string) {
    if (!this.links.delete(`${a}-${b}`)) return
    this.links.delete(`${b}-${a}`)
    this.members.get(a)?.onLeave(b)
    this.members.get(b)?.onLeave(a)
  }

  /** Delivers everything. Fails if the devices never stop sending. */
  settle() {
    for (let i = 0; this.queue.length; i++) {
      if (i > 1000) throw new Error('Endless exchange')
      this.queue.shift()!()
    }
  }

  private later(from: string, to: string, deliver: () => void) {
    this.queue.push(() => {
      if (this.links.has(`${from}-${to}`)) deliver()
    })
  }
}

let network: Network
let secret: string
let spaceId: string

/** A document with the list, as its owner has it. */
function newList(): Y.Doc {
  const doc = new Y.Doc()
  spaceId = initSpace(doc, 'Ours', ['berlin-ubahn'], '2026-12-31')
  secret = String(spaceMaps(doc).meta.get('secret'))
  return doc
}

function copyOf(doc: Y.Doc): Y.Doc {
  const copy = new Y.Doc()
  Y.applyUpdate(copy, Y.encodeStateAsUpdate(doc))
  return copy
}

function join(id: string, doc: Y.Doc, own: { spaceId?: string; secret?: string } = {}) {
  const device = { doc, peers: [] as Peer[], onSaveError: vi.fn<(error: unknown) => void>() }
  const transport = network.transport(id)
  const stop = startExchange(doc, transport, {
    spaceId,
    secret,
    ...own,
    me: { device: `device-${id}`, name: id },
    onPeersChange: (peers) => (device.peers = peers),
    onSaveError: device.onSaveError,
  })
  return Object.assign(device, { stop, transport })
}

function tick(doc: Y.Doc, itemId: string, by = '') {
  spaceMaps(doc).progress.set(itemId, { done: true, date: '2026-12-31', by })
}

const content = (doc: Y.Doc) => {
  const { meta, packs, progress } = spaceMaps(doc)
  return { meta: meta.toJSON(), packs: packs.toJSON(), progress: progress.toJSON() }
}
const ticks = (doc: Y.Doc) => [...spaceMaps(doc).progress.keys()].sort()

/** A peer that sends whatever a test wants. */
function stranger(id = 'mallory') {
  const received: Uint8Array[] = []
  const transport = network.transport(id)
  transport.listen({
    onJoin: () => {},
    onLeave: () => {},
    onMessage: (_from, message) => received.push(message as Uint8Array),
  })
  const send = (to: string, message: unknown) => {
    transport.send(to, message as Uint8Array<ArrayBuffer>)
    network.settle()
  }
  const encode = (value: unknown) => new TextEncoder().encode(JSON.stringify(value))
  const greet = (to: string, change = {}) =>
    send(
      to,
      Uint8Array.of(
        0,
        ...encode({ schemaVersion: SCHEMA_VERSION, spaceId, device: 'x', name: 'M', ...change }),
      ),
    )
  const update = (to: string, payload: Uint8Array) => {
    const message = new Uint8Array(payload.length + 1)
    message[0] = 2
    message.set(payload, 1)
    send(to, message)
  }
  return { received, send, greet, update }
}

/** What a changed app could send: a real update on top of the common state. */
function forge(doc: Y.Doc, edit: (copy: Y.Doc) => void): Uint8Array {
  const copy = copyOf(doc)
  const before = Y.encodeStateVector(copy)
  edit(copy)
  return Y.encodeStateAsUpdate(copy, before)
}

function setUp() {
  network = new Network()
  return newList()
}

afterEach(() => vi.restoreAllMocks())

describe('two devices', () => {
  it('exchange what they did apart, then every change', () => {
    const original = setUp()
    const [a, b] = [join('a', original), join('b', copyOf(original))]
    tick(a.doc, 'from-a')
    tick(b.doc, 'from-b')
    network.connect('a', 'b')
    expect(ticks(a.doc)).toEqual(['from-a', 'from-b'])
    expect(content(b.doc)).toEqual(content(a.doc))
    expect(a.peers).toMatchObject([{ state: 'synced', name: 'b', device: 'device-b' }])
    expect(b.peers).toMatchObject([{ state: 'synced', name: 'a' }])

    tick(a.doc, 'live-a')
    network.settle()
    tick(b.doc, 'live-b')
    network.settle()
    expect(ticks(a.doc)).toEqual(['from-a', 'from-b', 'live-a', 'live-b'])
    expect(content(b.doc)).toEqual(content(a.doc))
  })

  it('catch up after a break, also with the same place changed on both', () => {
    const original = setUp()
    const [a, b] = [join('a', original), join('b', copyOf(original))]
    network.connect('a', 'b')
    network.disconnect('a', 'b')
    expect(a.peers).toEqual([])
    tick(a.doc, 'same', 'a')
    tick(b.doc, 'same', 'b')
    tick(b.doc, 'other')
    network.connect('a', 'b')
    expect(ticks(a.doc)).toEqual(['other', 'same'])
    expect(content(b.doc)).toEqual(content(a.doc))
  })

  it('lose nothing that changes while they get to know each other', () => {
    const original = setUp()
    const [a, b] = [join('a', original), join('b', copyOf(original))]
    const { settle } = network
    network.settle = () => {}
    network.connect('a', 'b')
    tick(a.doc, 'early-a')
    tick(b.doc, 'early-b')
    network.settle = settle
    network.settle()
    expect(ticks(a.doc)).toEqual(['early-a', 'early-b'])
    expect(content(b.doc)).toEqual(content(a.doc))
  })

  it('send a change once, without an echo', () => {
    const original = setUp()
    const [a] = [join('a', original), join('b', copyOf(original))]
    network.connect('a', 'b')
    network.sent = []
    tick(a.doc, 'x')
    network.settle()
    expect(network.sent).toEqual([{ from: 'a', to: 'b', type: 2 }])
  })
})

describe('three devices', () => {
  it('pass changes on if not all of them can reach each other', () => {
    const original = setUp()
    const [a, b, c] = [original, copyOf(original), copyOf(original)].map((doc, i) =>
      join('abc'[i]!, doc),
    ) as [ReturnType<typeof join>, ReturnType<typeof join>, ReturnType<typeof join>]
    network.connect('a', 'b')
    network.connect('b', 'c')
    network.sent = []
    tick(a.doc, 'x')
    network.settle()
    expect(ticks(c.doc)).toEqual(['x'])
    // On to the next, but not back.
    expect(network.sent.map(({ from, to }) => from + to)).toEqual(['ab', 'bc'])
    tick(c.doc, 'y')
    network.settle()
    expect(content(a.doc)).toEqual(content(c.doc))
    expect(content(b.doc)).toEqual(content(c.doc))
  })

  it('stop sending when all are connected with each other', () => {
    const original = setUp()
    const devices = ['a', 'b', 'c'].map((id) => join(id, copyOf(original)))
    network.connect('a', 'b')
    network.connect('b', 'c')
    network.connect('a', 'c')
    network.sent = []
    tick(devices[0]!.doc, 'x')
    network.settle()
    expect(network.sent.length).toBeLessThanOrEqual(4)
    for (const { doc } of devices) expect(ticks(doc)).toEqual(['x'])
  })
})

describe('a device that waits for its first data', () => {
  it('gets the whole list, unchanged, and then takes part', () => {
    const original = setUp()
    tick(original, 'x')
    const [a, b] = [join('a', original), join('b', new Y.Doc())]
    network.connect('a', 'b')
    expect(content(b.doc)).toEqual(content(a.doc))
    expect(a.peers).toMatchObject([{ state: 'synced' }])
    expect(b.peers).toMatchObject([{ state: 'synced' }])
    tick(b.doc, 'y')
    network.settle()
    expect(ticks(a.doc)).toEqual(['x', 'y'])
  })

  it('is left empty by others who are waiting too, and then supplies them', () => {
    const original = setUp()
    const [b, c] = [join('b', new Y.Doc()), join('c', new Y.Doc())]
    network.connect('b', 'c')
    expect(Y.encodeStateVector(b.doc)).toEqual(Y.encodeStateVector(new Y.Doc()))
    expect(b.peers).toMatchObject([{ state: 'new' }])

    join('a', original)
    network.connect('a', 'b')
    expect(content(c.doc)).toEqual(content(original))
    expect(c.peers).toMatchObject([{ state: 'synced' }])
  })

  it.each([
    ['another secret', 'secret', 'x'.repeat(22)],
    ['another ID', 'spaceId', '00000000-0000-4000-8000-000000000000'],
  ])('refuses a list with %s', (_what, key, value) => {
    const original = setUp()
    const doc = new Y.Doc()
    const b = join('b', doc, { [key]: value })
    const other = stranger()
    network.connect('b', 'mallory')
    other.greet('b', { [key]: value })
    other.update('b', Y.encodeStateAsUpdate(original))
    expect(content(doc)).toEqual({ meta: {}, packs: {}, progress: {} })
    expect(b.peers).toMatchObject([{ state: 'refused' }])
  })
})

describe('untrusted peers', () => {
  function meet() {
    const doc = setUp()
    tick(doc, 'mine')
    const a = join('a', doc)
    const before = content(doc)
    const other = stranger()
    network.connect('a', 'mallory')
    return { a, doc, before, other }
  }

  it('get nothing before a valid greeting', () => {
    const { doc, before, other } = meet()
    other.send('a', Uint8Array.of(1, 0))
    other.update(
      'a',
      forge(doc, (copy) => tick(copy, 'x')),
    )
    // Only our own greeting has been sent.
    expect(other.received.map((message) => message[0])).toEqual([0])
    expect(content(doc)).toEqual(before)
  })

  it('cannot mix in another list', () => {
    const { a, doc, before, other } = meet()
    other.greet('a', { spaceId: '00000000-0000-4000-8000-000000000000' })
    other.send('a', Uint8Array.of(1, 0))
    other.update(
      'a',
      forge(doc, (copy) => tick(copy, 'x')),
    )
    expect(a.peers).toMatchObject([{ state: 'refused' }])
    expect(other.received).toHaveLength(1)
    expect(content(doc)).toEqual(before)
  })

  it.each([
    ['newer-app', SCHEMA_VERSION + 1],
    ['older-app', SCHEMA_VERSION - 1],
  ])('do not sync with a %s', (state, schemaVersion) => {
    const { a, doc, before, other } = meet()
    other.greet('a', { schemaVersion })
    other.send('a', Uint8Array.of(1, 0))
    other.update(
      'a',
      forge(doc, (copy) => tick(copy, 'x')),
    )
    expect(a.peers).toMatchObject([{ state }])
    expect(other.received).toHaveLength(1)
    expect(content(doc)).toEqual(before)
  })

  it.each([
    ['spaceId', '00000000-0000-4000-8000-000000000000'],
    ['secret', 'x'.repeat(22)],
    ['schemaVersion', SCHEMA_VERSION + 1],
    ['schemaVersion', 0],
  ])('cannot set %s to %s, and are ignored from then on', (key, value) => {
    const { a, doc, before, other } = meet()
    other.greet('a')
    other.update(
      'a',
      forge(doc, (copy) => {
        spaceMaps(copy).meta.set(key, value)
        tick(copy, 'x')
      }),
    )
    expect(a.peers).toMatchObject([{ state: 'refused' }])
    expect(content(doc)).toEqual(before)
    other.update(
      'a',
      forge(doc, (copy) => tick(copy, 'y')),
    )
    expect(content(doc)).toEqual(before)
  })

  it.each(['spaceId', 'secret', 'schemaVersion'])('cannot delete %s', (key) => {
    const { doc, before, other } = meet()
    other.greet('a')
    other.update(
      'a',
      forge(doc, (copy) => spaceMaps(copy).meta.delete(key)),
    )
    expect(content(doc)).toEqual(before)
  })

  it('cannot break anything with malformed messages', () => {
    const { a, doc, before, other } = meet()
    const junk = [
      ...[null, 'text', {}, new Uint8Array(), Uint8Array.of(9, 1), Uint8Array.of(0)],
      Uint8Array.of(0, ...new TextEncoder().encode('null')),
      Uint8Array.of(0, ...new TextEncoder().encode('{"schemaVersion":"1","device":3}')),
    ]
    for (const message of junk) other.send('a', message)
    expect(a.peers).toEqual([])
    other.greet('a')
    for (const message of junk) other.send('a', message)
    for (let i = 0; i < 20; i++) {
      other.send('a', Uint8Array.of(1, 255, 255, 255))
      other.update('a', Uint8Array.of(i, 200, 3, 255, 1))
    }
    expect(content(doc)).toEqual(before)
    // It asks again after an unusable update, but not forever.
    expect(other.received.length).toBeLessThan(10)

    other.update(
      'a',
      forge(doc, (copy) => tick(copy, 'fine')),
    )
    expect(ticks(doc)).toEqual(['fine', 'mine'])
  })

  it('are asked again if something in between is missing', () => {
    const { doc, before, other } = meet()
    other.greet('a')
    const copy = copyOf(doc)
    tick(copy, 'first')
    const between = Y.encodeStateVector(copy)
    tick(copy, 'second')
    const asked = other.received.length
    other.update('a', Y.encodeStateAsUpdate(copy, between))
    expect(content(doc)).toEqual(before)
    expect(other.received.slice(asked).map((message) => message[0])).toEqual([1])
    other.update('a', Y.encodeStateAsUpdate(copy))
    expect(ticks(doc)).toEqual(['first', 'mine', 'second'])
  })

  it('cannot send more than a list may have', () => {
    const { a, doc, before, other } = meet()
    other.greet('a', { name: 'x'.repeat(5000) })
    expect(a.peers).toEqual([])
    other.greet('a')
    const asked = other.received.length
    other.update('a', new Uint8Array(MAX_UPDATE_BYTES + 1))
    // Not even looked at: otherwise it would ask again.
    expect(other.received).toHaveLength(asked)
    // Small enough by itself, but not together with what is there.
    other.update('a', new Uint8Array(MAX_UPDATE_BYTES))
    expect(a.peers).toMatchObject([{ state: 'refused' }])
    expect(content(doc)).toEqual(before)
  })
})

describe('the end', () => {
  it.each(['destroying the document', 'stopping'])('%s ends all connections', (how) => {
    const original = setUp()
    const [a, b] = [join('a', original), join('b', copyOf(original))]
    network.connect('a', 'b')
    if (how === 'stopping') b.stop()
    else b.doc.destroy()
    expect(b.transport.closed).toBe(true)
    expect(a.peers).toEqual([])
    network.sent = []
    tick(b.doc, 'x')
    tick(a.doc, 'y')
    network.settle()
    expect(network.sent).toEqual([])
    expect(ticks(a.doc)).toEqual(['y'])
  })

  it('reports changes that arrive but cannot be stored', () => {
    const original = setUp()
    const [a, b] = [join('a', original), join('b', copyOf(original))]
    network.connect('a', 'b')
    b.doc.on('update', () => {
      throw new Error('database closed')
    })
    tick(a.doc, 'x')
    network.settle()
    expect(b.onSaveError).toHaveBeenCalledOnce()
  })
})
