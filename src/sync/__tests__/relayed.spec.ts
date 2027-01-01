import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as Y from 'yjs'
import { deflate } from '../encoding'
import { startExchange } from '../exchange'
import { openPackets } from '../packets'
import { connectRelayed } from '../relayed'
import { initSpace, spaceMaps } from '../space'

const SPACE = '5c1c2d1e-0000-4000-8000-000000000001'
const SECRET = 'a-secret-for-testing'

/** Counts encryption and compression, which fake timers don't know about. */
const work = vi.hoisted(() => ({
  running: 0,
  counted:
    <A extends unknown[], R>(task: (...args: A) => Promise<R>) =>
    async (...args: A) => {
      work.running++
      try {
        return await task(...args)
      } finally {
        work.running--
      }
    },
}))

vi.mock('../encoding', async (importOriginal) => {
  const original = await importOriginal<typeof import('../encoding')>()
  return {
    ...original,
    deflate: work.counted(original.deflate),
    inflate: work.counted(original.inflate),
  }
})

/** Lets time pass, and everything finish that happens meanwhile. */
async function seconds(duration: number) {
  for (let passed = 0; passed < duration * 1000; passed += 50) {
    vi.advanceTimersByTime(50)
    for (let quiet = 0; quiet < 3; quiet = work.running ? 0 : quiet + 1) {
      await new Promise((resolve) => setImmediate(resolve))
    }
  }
}

interface NostrEvent {
  kind: number
  tags: string[][]
  content: string
}

class Relay {
  sockets = new Set<Socket>()
  /** Everything that was sent here. */
  events: NostrEvent[] = []
  /** When to deliver an event, in ms: once for each number. */
  route: () => number[] = () => [30]

  publish(event: NostrEvent) {
    for (const delay of this.route()) setTimeout(() => this.deliver(event), delay)
  }

  deliver(event: NostrEvent) {
    for (const socket of this.sockets) {
      for (const [id, { kinds, '#x': topics }] of socket.subscriptions) {
        if (!kinds.includes(event.kind) || !topics.includes(event.tags[0]![1]!)) continue
        socket.receive(['EVENT', id, event])
      }
    }
  }
}

class Socket extends EventTarget {
  readyState: number = WebSocket.OPEN
  bufferedAmount = 0
  subscriptions = new Map<string, { kinds: number[]; '#x': string[] }>()
  requests = 0
  events = 0
  constructor(public relay: Relay) {
    super()
    relay.sockets.add(this)
  }
  receive(message: unknown) {
    this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(message) }))
  }
  send(text: string) {
    const [type, first, filter] = JSON.parse(text)
    if (type === 'REQ') {
      this.requests++
      this.subscriptions.set(first, filter)
    } else if (type === 'CLOSE') this.subscriptions.delete(first)
    else {
      this.events++
      this.relay.events.push(first)
      this.relay.publish(first)
    }
  }
  close() {
    this.readyState = WebSocket.CLOSED
    this.relay.sockets.delete(this)
  }
}

let relays: Relay[]
let opened: { close(): void }[]
const sentBytes = () => relays.flatMap(({ events }) => events).map(({ content }) => content.length)

function open(device: string, { secret = SECRET, listen = true } = {}) {
  const transport = connectRelayed({
    spaceId: SPACE,
    secret,
    device,
    sockets: () => result.sockets as unknown as WebSocket[],
    isDirect: (other) => result.direct.has(other),
  })
  const result = {
    transport,
    sockets: relays.map((relay) => new Socket(relay)),
    /** Devices that are connected in another way. */
    direct: new Set<string>(),
    /** IDs of those who are connected through the relays. */
    peers: [] as string[],
    joined: 0,
    left: 0,
    messages: [] as Uint8Array[],
    say: (...bytes: number[]) => result.sendAll(Uint8Array.from(bytes)),
    sendAll: (message: Uint8Array<ArrayBuffer>) =>
      result.peers.forEach((peer) => transport.send(peer, message)),
    heard: () => result.messages.map((message) => message[0]),
  }
  if (listen) {
    transport.listen({
      onJoin: (id) => {
        result.joined++
        result.peers.push(id)
      },
      onLeave: (id) => {
        result.left++
        result.peers = result.peers.filter((peer) => peer !== id)
      },
      onMessage: (_id, message) => void result.messages.push(message as Uint8Array),
    })
  }
  opened.push(transport)
  return result
}

/** Someone who knows the secret, but doesn't keep to the rules. */
async function openHostile() {
  const sockets = relays.map((relay) => new Socket(relay)) as unknown as WebSocket[]
  const packets = await openPackets(
    { spaceId: SPACE, secret: SECRET },
    () => sockets,
    () => {},
  )
  packets.subscribe()
  opened.push(packets)
  const send = async (header: object, data?: Uint8Array<ArrayBuffer>) => {
    const event = await packets.seal({ from: 'mallory', device: 'mallory', ...header }, data)
    for (const socket of packets.connected()) socket.send(event)
  }
  return { send }
}

/** Connected through the relays. */
async function openPair() {
  const [alice, bob] = [open('alice'), open('bob')]
  await seconds(6)
  expect([alice.peers.length, bob.peers.length]).toEqual([1, 1])
  return { alice, bob }
}

/** Loses, repeats and delays events. */
function badRoute(seed: number) {
  // Nearly the same in each run.
  const random = () => (seed = (seed * 48_271) % 2_147_483_647) / 2_147_483_647
  return () =>
    random() < 0.25 ? [] : Array.from({ length: random() < 0.3 ? 2 : 1 }, () => random() * 1500)
}

function useBadRelays() {
  relays.forEach((relay, i) => (relay.route = badRoute(123_456_789 * (i + 1))))
}

/** Doesn't get smaller when it is compressed. */
function noise(length: number) {
  const bytes = new Uint8Array(length)
  for (let i = 0; i < length; i += 65_536) crypto.getRandomValues(bytes.subarray(i, i + 65_536))
  return bytes
}

beforeEach(() => {
  work.running = 0
  vi.useFakeTimers({
    toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'],
  })
  const { subtle } = crypto
  const names = ['importKey', 'deriveBits', 'deriveKey', 'digest', 'encrypt', 'decrypt'] as const
  for (const name of names) {
    const original = subtle[name].bind(subtle) as (...args: unknown[]) => Promise<never>
    vi.spyOn(subtle, name).mockImplementation(work.counted(original))
  }
  relays = [new Relay(), new Relay(), new Relay()]
  opened = []
})

afterEach(() => {
  for (const { close } of opened) close()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('a link', () => {
  it('starts when there is no direct connection after a while', async () => {
    const [alice, bob] = [open('alice'), open('bob')]
    await seconds(4)
    expect([alice.joined, bob.joined]).toEqual([0, 0])
    await seconds(2)
    expect([alice.joined, bob.joined]).toEqual([1, 1])
    alice.say(1)
    alice.say(2)
    bob.say(3)
    await seconds(1)
    expect(bob.heard()).toEqual([1, 2])
    expect(alice.heard()).toEqual([3])
    await seconds(120)
    expect([alice.joined, bob.joined, alice.left, bob.left]).toEqual([1, 1, 0, 0])
  })

  it('starts as soon as one side wants it', async () => {
    const [alice, bob] = [open('alice'), open('bob')]
    bob.direct.add('alice')
    await seconds(6)
    alice.say(1)
    await seconds(1)
    expect(bob.heard()).toEqual([1])
  })

  it('isn’t used while there is a direct connection, and comes back after it', async () => {
    const [alice, bob] = [open('alice'), open('bob')]
    const setDirect = (isDirect: boolean) => {
      if (isDirect) {
        alice.direct.add('bob')
        bob.direct.add('alice')
      } else for (const { direct } of [alice, bob]) direct.clear()
    }
    setDirect(true)
    await seconds(30)
    expect(alice.joined + bob.joined).toBe(0)
    setDirect(false)
    await seconds(6)
    expect([alice.peers.length, bob.peers.length]).toEqual([1, 1])
    // It overlaps for a while.
    setDirect(true)
    await seconds(10)
    expect([alice.peers.length, bob.peers.length]).toEqual([1, 1])
    await seconds(15)
    expect([alice.peers.length, bob.peers.length]).toEqual([0, 0])
    setDirect(false)
    await seconds(6)
    expect([alice.peers.length, bob.peers.length]).toEqual([1, 1])
    alice.say(1)
    await seconds(1)
    expect(bob.heard()).toEqual([1])
  })

  it('connects everyone, also who comes later, but not the tabs of one device', async () => {
    const { alice, bob } = await openPair()
    const [second, carol] = [open('alice'), open('carol')]
    await seconds(6)
    expect(alice.peers).toHaveLength(2)
    expect(second.peers).toHaveLength(2)
    expect(bob.peers).toHaveLength(3)
    expect(carol.peers).toHaveLength(3)
    carol.say(1)
    await seconds(1)
    for (const other of [alice, second, bob]) expect(other.heard()).toEqual([1])
  })

  it('ends with a goodbye, also when a relay repeats everything', async () => {
    const { alice, bob } = await openPair()
    alice.say(1)
    await seconds(1)
    alice.transport.close()
    await seconds(0.1)
    expect(bob.peers).toEqual([])
    expect(alice.sockets.every(({ subscriptions }) => !subscriptions.size)).toBe(true)
    for (const relay of relays) for (const event of relay.events) relay.deliver(event)
    await seconds(20)
    expect([bob.joined, bob.messages.length]).toEqual([1, 1])
  })

  it('ends when nothing is heard for a while', async () => {
    const { alice, bob } = await openPair()
    alice.sockets.forEach((socket) => socket.close())
    await seconds(30)
    expect(bob.peers).toHaveLength(1)
    await seconds(40)
    expect(bob.peers).toEqual([])
  })

  it('starts anew after nothing could be delivered for long', async () => {
    const { alice, bob } = await openPair()
    // Presence still gets through, which is smaller than any message.
    const smallest = Math.min(...sentBytes())
    const deliver = Relay.prototype.deliver
    vi.spyOn(Relay.prototype, 'deliver').mockImplementation(function (this: Relay, event) {
      if (event.content.length < smallest + 20) deliver.call(this, event)
    })
    alice.say(1)
    await seconds(50)
    expect(alice.left).toBeGreaterThan(0)
    expect(bob.messages).toEqual([])

    vi.mocked(Relay.prototype.deliver).mockRestore()
    await seconds(60)
    expect([alice.peers.length, bob.peers.length]).toEqual([1, 1])
    alice.say(2)
    bob.say(3)
    await seconds(1)
    expect(bob.heard()).toEqual([2])
    expect(alice.heard()).toEqual([3])
  })
})

describe('messages', () => {
  it('arrive whole and in order, however bad the relays are', async () => {
    useBadRelays()
    const [alice, bob] = [open('alice'), open('bob')]
    await seconds(35)
    expect([alice.peers.length, bob.peers.length]).toEqual([1, 1])
    const large = noise(200_000)
    for (let i = 0; i < 40; i++) {
      if (i === 20) alice.sendAll(large)
      alice.say(i)
      bob.say(100 + i)
      await seconds(0.2)
    }
    await seconds(90)
    expect([alice.joined, bob.joined]).toEqual([1, 1])
    expect(alice.heard()).toEqual(Array.from({ length: 40 }, (_, i) => 100 + i))
    expect(bob.messages.filter(({ length }) => length === 1).map(([i]) => i)).toEqual(
      Array.from({ length: 40 }, (_, i) => i),
    )
    expect(Buffer.compare(bob.messages[20]!, large)).toBe(0)
  })

  it('are split so that relays take them, and few are on the way at a time', async () => {
    const { alice, bob } = await openPair()
    const before = relays[0]!.events.length
    relays.forEach((relay) => (relay.route = () => []))
    alice.sendAll(noise(500_000))
    await seconds(1)
    expect(relays[0]!.events).toHaveLength(before + 3)
    relays.forEach((relay) => (relay.route = () => [30]))
    await seconds(20)
    expect(bob.messages[0]).toHaveLength(500_000)
    expect(Math.max(...sentBytes())).toBeLessThan(45_000)
  })

  it('in quick succession are sent together, as relays limit the number of events', async () => {
    const { alice, bob } = await openPair()
    const before = sentBytes().length
    for (let i = 0; i < 200; i++) {
      alice.say(i)
      if (i % 20 === 0) await seconds(0.1)
    }
    await seconds(2)
    expect(bob.heard()).toEqual(Array.from({ length: 200 }, (_, i) => i))
    expect(sentBytes().length - before).toBeLessThan(30)
  })

  it('take other relays when some lose everything', async () => {
    const { alice, bob } = await openPair()
    relays[0]!.route = relays[1]!.route = () => []
    alice.say(1)
    await seconds(4)
    expect(bob.heard()).toEqual([1])
    // From now on at once.
    alice.say(2)
    await seconds(0.5)
    expect(bob.heard()).toEqual([1, 2])
  })

  it('continue on new connections to the relays', async () => {
    const { alice, bob } = await openPair()
    alice.sockets.forEach((socket) => socket.close())
    alice.sockets = []
    bob.say(1)
    alice.say(2)
    await seconds(5)
    alice.sockets = relays.map((relay) => new Socket(relay))
    await seconds(15)
    expect(alice.heard()).toEqual([1])
    expect(bob.heard()).toEqual([2])
    expect([alice.left, bob.left]).toEqual([0, 0])
  })

  it('avoid relays that refuse us, until trying again later', async () => {
    const { alice, bob } = await openPair()
    const [refusing] = alice.sockets
    const [id] = [...refusing!.subscriptions.keys()]
    refusing!.subscriptions.clear()
    refusing!.receive(['CLOSED', id, 'error: too busy'])
    const before = refusing!.events
    alice.say(1)
    await seconds(0.1)
    expect(refusing!.events).toBe(before)
    expect(bob.heard()).toEqual([1])
    await seconds(50)
    expect(refusing!.requests).toBe(1)
    await seconds(15)
    expect(refusing!.requests).toBe(2)
  })
})

describe('what relays see', () => {
  it('is neither the list nor the device nor the message', async () => {
    const { alice } = await openPair()
    alice.sendAll(new TextEncoder().encode('Alexanderplatz'))
    await seconds(1)
    const all = relays
      .flatMap(({ events }) => events)
      .map((event) => JSON.stringify(event) + Buffer.from(event.content, 'base64url').toString())
    for (const text of [SPACE, SECRET, 'alice', 'Alexanderplatz', 'type', ...alice.peers]) {
      expect(all.join()).not.toContain(text)
    }
  })

  it('is nothing to those with another secret', async () => {
    const [alice, eve] = [open('alice'), open('eve', { secret: 'another-secret-here' })]
    await seconds(10)
    expect([alice.joined, eve.joined]).toEqual([0, 0])
    const topics = relays.flatMap(({ events }) => events.map(({ tags }) => tags[0]![1]))
    expect(new Set(topics).size).toBe(2)
  })
})

describe('bad input', () => {
  it('from a relay is ignored', async () => {
    const { alice, bob } = await openPair()
    const event = relays[0]!.events.at(-1)!
    const contents = ['', 'x', '{}', 'A'.repeat(40), event.content.slice(0, -4) + 'AAAA', 5, null]
    for (const content of contents) relays[0]!.deliver({ ...event, content: content as string })
    const [id] = [...alice.sockets[0]!.subscriptions.keys()]
    for (const message of [id, [id], ['EVENT', id], ['EVENT', id, null], { id }]) {
      alice.sockets[0]!.receive(message)
    }
    alice.say(1)
    bob.say(2)
    await seconds(1)
    expect(bob.heard()).toEqual([1])
    expect(alice.heard()).toEqual([2])
    expect([alice.joined, bob.joined]).toEqual([1, 1])
  })

  it('from someone with the secret can’t open any number of links', async () => {
    const alice = open('alice')
    await seconds(1)
    const mallory = await openHostile()
    for (let i = 0; i < 100; i++) await mallory.send({ type: 'here', from: `m${i}` })
    await seconds(6)
    expect(alice.peers).toHaveLength(10)
  })

  /** Mallory as well as Bob have a link with Alice. */
  async function openWithMallory() {
    const { alice, bob } = await openPair()
    const [to] = bob.peers
    const mallory = await openHostile()
    await mallory.send({ type: 'here' })
    await seconds(5)
    expect(alice.peers).toHaveLength(2)
    const data = (batch: unknown, part: unknown, of: unknown, bytes: Uint8Array<ArrayBuffer>) =>
      mallory.send({ type: 'data', to, link: 1, re: 0, batch, part, of }, bytes)
    return { alice, bob, mallory, to, data }
  }

  it('is accepted from the same person if it keeps to the rules', async () => {
    const { alice, data } = await openWithMallory()
    await data(1, 0, 1, await deflate(Uint8Array.of(0, 0, 0, 1, 42)))
    await seconds(1)
    expect(alice.heard()).toEqual([42])
  })

  it.each([
    ['not compressed', () => Uint8Array.of(1, 2, 3)],
    ['more than it says', () => deflate(Uint8Array.of(0, 0, 0, 1, 42, 43))],
    ['less than it says', () => deflate(Uint8Array.of(0, 0, 0, 9, 42))],
    ['larger than any message when unpacked', () => deflate(new Uint8Array(9_000_000))],
  ])('ends the link if it is %s', async (_what, bytes) => {
    const { alice, bob, data } = await openWithMallory()
    await data(1, 0, 1, await bytes())
    await seconds(10)
    expect(alice.messages).toEqual([])
    expect(alice.peers).toHaveLength(1)
    bob.say(1)
    await seconds(1)
    expect(alice.heard()).toEqual([1])
  })

  it('is ignored if it makes no sense', async () => {
    const { alice, bob, mallory, to, data } = await openWithMallory()
    const bytes = await deflate(Uint8Array.of(0, 0, 0, 1, 42))
    for (const [batch, part, of] of [
      [1, 0, 1e9],
      [1, 5, 2],
      [1, -1, 2],
      [1, '0', 1],
      [2, 0, 1],
      [0, 0, 1],
      [null, 0, 1],
      [1, 0, 0],
      [1, 0.5, 2],
    ]) {
      await data(batch, part, of, bytes)
    }
    await data(1, 0, 1, noise(31_000))
    for (const header of [
      {},
      { type: 'end' },
      { type: 'ack', link: 1, re: 2, batch: 1, parts: 1 },
    ]) {
      await mallory.send({ to, ...header })
      await mallory.send({ to, ...header, from: 5 })
      await mallory.send({ to, ...header, device: null })
    }
    await seconds(2)
    bob.say(1)
    await seconds(1)
    expect(alice.heard()).toEqual([1])
  })
})

it('keeps lists in sync, like a direct connection', async () => {
  useBadRelays()
  const docs = [new Y.Doc(), new Y.Doc()] as const
  initSpace(docs[0], 'Ours', ['berlin-ubahn'], '2026-12-31')
  const { meta } = spaceMaps(docs[0])
  const [spaceId, secret] = [String(meta.get('spaceId')), String(meta.get('secret'))]
  const states = docs.map((doc, i) => {
    const device = `device-${i}`
    const state = { current: '', transport: open(device, { listen: false }).transport }
    startExchange(doc, state.transport, {
      spaceId,
      secret,
      me: { device, name: device },
      onPeersChange: ([peer]) => (state.current = `${peer?.name} ${peer?.state}`),
    })
    return state
  })
  await seconds(60)
  expect(states.map(({ current }) => current)).toEqual(['device-1 synced', 'device-0 synced'])
  for (const [i, doc] of docs.entries()) {
    for (let n = 0; n < 150; n++) {
      spaceMaps(doc).progress.set(`pack/${i}-${n}`, { done: true, date: '2027-01-01', by: '' })
    }
  }
  await seconds(30)
  expect(spaceMaps(docs[0]).progress.size).toBe(300)
  expect(spaceMaps(docs[1]).progress.size).toBe(300)
})
