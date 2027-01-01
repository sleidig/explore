import { deflate, inflate } from './encoding'
import { MAX_MESSAGE_BYTES, type Transport, type TransportHandlers } from './exchange'
import { openPackets, type Packet, type Packets } from './packets'
import { uuid } from './uuid'

const CHECK_MS = 500
const PRESENCE_MS = 25_000
/** Without a goodbye, someone counts as gone after this time. */
const SILENCE_MS = 60_000
/** How long to wait for a direct connection before using the relays. */
const DIRECT_FIRST_MS = 4500
/** How long to keep using the relays when there is a direct connection again. */
const OVERLAP_MS = 20_000
/** Changes in quick succession are sent together, as relays limit the number of events. */
const MIN_GAP_MS = 300
const ACK_DELAY_MS = 250
/** More copies within this time come from using several relays, not from a lost confirmation. */
const COPIES_MS = 1000
const RESEND_MS = 2500
const MAX_RESEND_MS = 10_000
/** More patience while the network is slow to take what we have sent already. */
const BUSY_MS = 10_000
const GIVE_UP_MS = 45_000
const MAX_RETRY_MS = 60_000

/** Number of relays to send through at a time. Parts that get lost are sent through the next ones. */
const RELAYS_AT_ONCE = 2
/** About 40 KB as an event. */
const PART_BYTES = 30_000
/** Number of parts to send before the first of them is confirmed. */
const WINDOW = 3

// The same secret doesn't make everyone trustworthy, so nothing may grow without limits.
const MAX_SESSIONS = 30
const MAX_LINKS = 10
/** Each message follows its length, which takes 4 bytes. */
const MAX_BATCH_BYTES = MAX_MESSAGE_BYTES + 4
/** Compression can make data a little larger. */
const MAX_PARTS = Math.ceil((MAX_BATCH_BYTES * 1.01) / PART_BYTES)
const MAX_QUEUE_BYTES = 2 * MAX_BATCH_BYTES

/** The list on another device, or in one of its tabs, from opening to closing it. */
interface Session {
  id: string
  device: string
  seenAt: number
  /** Said goodbye or sent nonsense. What still arrives from it is late. */
  isGone: boolean
  link: Link | null
  /** When to start a link, unless there is a direct connection by then. */
  linkAt: number
  failures: number
  /** The latest link of the other side that has ended. Packets about it may still arrive. */
  lastTheirs: number
}

/**
 * Both sides count their own links, and name both numbers in each packet. So they notice when the
 * other side has started anew, and old packets do no harm.
 *
 * Messages are sent in batches: all that are waiting, compressed together and split into parts. The
 * next batch has to wait until all parts of the current one are confirmed.
 */
interface Link {
  mine: number
  /** 0 until we know it. */
  theirs: number
  /** Since when there is a direct connection as well. */
  directSince: number | null
  isOver: boolean
  /** Which relays to use next. */
  relay: number
  /** Where the latest packet came from. */
  heardOn: WebSocket | null

  waiting: Uint8Array[]
  waitingBytes: number
  isPacking: boolean
  batch: number
  batchAt: number
  partCount: number
  /** Parts that aren't confirmed yet. */
  parts: Map<number, { data: Uint8Array<ArrayBuffer>; tries: number; resendAt: number }>
  confirmedAt: number

  expected: number
  received: Map<number, Uint8Array>
  isUnpacking: boolean
  ackTimer: ReturnType<typeof setTimeout> | undefined
  ackedAt: number
}

export interface RelayedOptions {
  spaceId: string
  secret: string
  device: string
  sockets: () => WebSocket[]
  /** True if a device is connected directly, and up to date. */
  isDirect: (device: string) => boolean
}

/** Reaches devices that can't be connected with directly, through the relays. */
export function connectRelayed(options: RelayedOptions): Transport {
  const id = uuid()
  const sessions = new Map<string, Session>()
  let packets: Packets | null = null
  let handlers: TransportHandlers
  let timer: ReturnType<typeof setInterval> | undefined
  let isClosed = false
  let links = 0
  let presentAt = -Infinity
  /** Ready to be sent: there is no time for encryption when leaving. */
  let here = ''
  let goodbye = ''

  async function start() {
    const opened = await openPackets(options, options.sockets, onPacket)
    if (isClosed) return opened.close()
    packets = opened
    await present()
    if (isClosed) return
    timer = setInterval(check, CHECK_MS)
    check()
  }

  const seal = (header: object, data?: Uint8Array<ArrayBuffer>) =>
    packets!.seal({ from: id, device: options.device, ...header }, data)

  async function present() {
    presentAt = Date.now()
    const both = await Promise.all([seal({ type: 'here' }), seal({ type: 'bye' })])
    if (isClosed) return
    ;[here, goodbye] = both
    for (const socket of packets!.connected()) socket.send(here)
  }

  function check() {
    if (!packets) return
    for (const socket of packets.subscribe()) socket.send(here)
    const now = Date.now()
    if (now - presentAt > PRESENCE_MS) void present()
    for (const session of sessions.values()) {
      if (now - session.seenAt > SILENCE_MS) {
        end(session)
        sessions.delete(session.id)
      } else if (!session.isGone) checkLink(session, now)
    }
  }

  function checkLink(session: Session, now: number) {
    const { link } = session
    const isDirect = options.isDirect(session.device)
    if (isDirect) session.linkAt = now + DIRECT_FIRST_MS
    if (!link) {
      if (now >= session.linkAt) begin(session, 0)
      return
    }
    link.directSince = isDirect ? (link.directSince ?? now) : null
    if (link.directSince !== null && now - link.directSince > OVERLAP_MS) {
      tellEnd(session, link.theirs)
      end(session)
    } else if (link.parts.size && now - link.confirmedAt > GIVE_UP_MS) {
      tellEnd(session, link.theirs)
      end(session)
      session.failures++
      session.linkAt = now + Math.min(DIRECT_FIRST_MS * 2 ** session.failures, MAX_RETRY_MS)
    } else transmit(session, link)
  }

  function onPacket({ header, data }: Packet, socket: WebSocket) {
    const { type, from, to, device } = header
    if (isClosed || !isId(from) || !isId(device)) return
    // Our own packets come back, and other tabs of this browser have a shorter way.
    if (from === id || device === options.device) return
    let session = sessions.get(from)
    if (session?.isGone) return
    if (type === 'bye') {
      if (session) leave(session)
      return
    }
    const now = Date.now()
    if (!session) {
      if (sessions.size >= MAX_SESSIONS) return
      session = {
        id: from,
        device,
        seenAt: now,
        isGone: false,
        link: null,
        linkAt: now + DIRECT_FIRST_MS,
        failures: 0,
        lastTheirs: 0,
      }
      sessions.set(from, session)
      // So that someone who has just come needn't wait for the next time.
      void present()
    }
    session.seenAt = now
    if (to !== id) return
    if (type === 'data') onData(session, header, data, socket)
    else if (type === 'ack') onAck(session, header)
    else if (type === 'end' && session.link?.mine === header.re) end(session)
  }

  function begin(session: Session, theirs: number): Link | null {
    if ([...sessions.values()].filter(({ link }) => link).length >= MAX_LINKS) return null
    const link: Link = {
      mine: ++links,
      theirs,
      directSince: null,
      isOver: false,
      relay: 0,
      heardOn: null,
      waiting: [],
      waitingBytes: 0,
      isPacking: false,
      batch: 0,
      batchAt: -Infinity,
      partCount: 0,
      parts: new Map(),
      confirmedAt: 0,
      expected: 1,
      received: new Map(),
      isUnpacking: false,
      ackTimer: undefined,
      ackedAt: -Infinity,
    }
    session.link = link
    handlers.onJoin(session.id)
    return link
  }

  function end(session: Session) {
    const { link } = session
    if (!link) return
    link.isOver = true
    clearTimeout(link.ackTimer)
    session.link = null
    session.linkAt = Date.now() + DIRECT_FIRST_MS
    session.lastTheirs = Math.max(session.lastTheirs, link.theirs)
    handlers.onLeave(session.id)
  }

  function leave(session: Session) {
    session.isGone = true
    end(session)
  }

  /** Says that one of their links has no counterpart here. */
  function tellEnd(session: Session, theirs: number) {
    if (theirs) void send(0, { type: 'end', to: session.id, re: theirs })
  }

  /** The link that a packet belongs to. Null if it has ended. */
  function findLink(session: Session, { link: theirs, re: mine }: Packet['header']): Link | null {
    if (!isCount(theirs) || (mine !== 0 && !isCount(mine))) return null
    const { link } = session
    if (link && (link.theirs || theirs) === theirs) {
      // They may not know our number yet.
      const isCurrent = mine === link.mine || (mine === 0 && theirs > session.lastTheirs)
      if (!isCurrent) return null
      link.theirs = theirs
      return link
    }
    if (mine !== 0 || theirs <= Math.max(session.lastTheirs, link?.theirs ?? 0)) return null
    // The other side has started a link, maybe as it has given up the last one.
    end(session)
    return begin(session, theirs)
  }

  async function send(
    relay: number,
    header: object,
    data?: Uint8Array<ArrayBuffer>,
    /** A relay to start with. */
    preferred: WebSocket | null = null,
  ) {
    const event = await seal(header, data)
    if (isClosed) return
    const all = packets!.connected()
    const first = relay % all.length
    const sorted = [...all.slice(first), ...all.slice(0, first)]
    sorted.sort((a, b) => Number(b === preferred) - Number(a === preferred))
    for (const socket of sorted.slice(0, RELAYS_AT_ONCE)) socket.send(event)
  }

  /** Makes a batch of all waiting messages, when the current one is done. */
  async function pack(session: Session, link: Link) {
    if (link.isPacking || link.parts.size || !link.waiting.length) return
    link.isPacking = true
    await pause(link.batchAt + MIN_GAP_MS - Date.now())
    const messages: Uint8Array[] = []
    let bytes = 0
    for (const message of link.waiting) {
      if (bytes + 4 + message.length > MAX_BATCH_BYTES) break
      bytes += 4 + message.length
      messages.push(message)
    }
    link.waiting.splice(0, messages.length)
    link.waitingBytes -= bytes
    const packed = await deflate(join(messages))
    link.isPacking = false
    link.batch++
    link.partCount = Math.ceil(packed.length / PART_BYTES)
    link.batchAt = link.confirmedAt = Date.now()
    for (let part = 0; part < link.partCount; part++) {
      const data = packed.slice(part * PART_BYTES, (part + 1) * PART_BYTES)
      link.parts.set(part, { data, tries: 0, resendAt: 0 })
    }
    transmit(session, link)
  }

  function transmit(session: Session, link: Link) {
    if (link.isOver || !packets?.connected().length) return
    const now = Date.now()
    const patience = packets.isBusy() ? BUSY_MS : 0
    const due = [...link.parts]
      .slice(0, WINDOW)
      .filter(([, { tries, resendAt }]) => !tries || now >= resendAt + patience)
    if (due.some(([, { tries }]) => tries)) link.relay += RELAYS_AT_ONCE
    const { mine, theirs, batch, partCount: of } = link
    for (const [part, sent] of due) {
      sent.resendAt = now + Math.min(RESEND_MS * 2 ** sent.tries++, MAX_RESEND_MS)
      const header = { type: 'data', to: session.id, link: mine, re: theirs, batch, part, of }
      void send(link.relay, header, sent.data)
    }
  }

  function onAck(session: Session, header: Packet['header']) {
    const link = findLink(session, header)
    if (!link || header.batch !== link.batch || !link.parts.size) return
    const { size } = link.parts
    if (header.done === true) link.parts.clear()
    else if (Array.isArray(header.parts)) {
      for (const part of header.parts) link.parts.delete(part as number)
    }
    if (link.parts.size === size) return
    link.confirmedAt = Date.now()
    session.failures = 0
    if (link.parts.size) transmit(session, link)
    else void pack(session, link)
  }

  function ack(session: Session, link: Link, batch: number) {
    clearTimeout(link.ackTimer)
    link.ackTimer = undefined
    link.ackedAt = Date.now()
    const { mine, theirs, received } = link
    const state = batch < link.expected ? { done: true } : { parts: [...received.keys()] }
    const header = { type: 'ack', to: session.id, link: mine, re: theirs, batch, ...state }
    void send(link.relay, header, undefined, link.heardOn)
  }

  function onData(session: Session, header: Packet['header'], data: Uint8Array, socket: WebSocket) {
    const link = findLink(session, header)
    if (!link) {
      if (isCount(header.link)) tellEnd(session, header.link)
      return
    }
    link.heardOn = socket
    const { batch, part, of } = header
    if (!isCount(batch) || !isCount(of) || of > MAX_PARTS || data.length > PART_BYTES) return
    if (batch > link.expected || link.isUnpacking) return
    if (batch < link.expected || link.received.has(part as number)) {
      if (Date.now() - link.ackedAt >= COPIES_MS) ack(session, link, batch)
      return
    }
    if (part !== 0 && !(isCount(part) && part < of)) return
    link.received.set(part, data)
    if (link.received.size >= of) void unpack(session, link, of)
    else link.ackTimer ??= setTimeout(() => ack(session, link, link.expected), ACK_DELAY_MS)
  }

  async function unpack(session: Session, link: Link, partCount: number) {
    link.isUnpacking = true
    let messages: Uint8Array[]
    try {
      const parts = Array.from({ length: partCount }, (_, part) => link.received.get(part)!)
      messages = split(await inflate(concat(parts), MAX_BATCH_BYTES))
    } catch {
      return leave(session)
    }
    if (link.isOver || isClosed) return
    link.isUnpacking = false
    link.received.clear()
    link.expected++
    ack(session, link, link.expected - 1)
    for (const message of messages) {
      if (!link.isOver) handlers.onMessage(session.id, message)
    }
  }

  return {
    listen(given) {
      handlers = given
      // Without it, direct connections still work.
      start().catch((error: unknown) => {
        console.error('Relays can only be used for finding others', error)
      })
    },
    send(peerId, message) {
      const session = sessions.get(peerId)
      const link = session?.link
      if (!link || message.length > MAX_MESSAGE_BYTES) return
      link.waiting.push(message)
      link.waitingBytes += 4 + message.length
      if (link.waitingBytes > MAX_QUEUE_BYTES) leave(session)
      else void pack(session, link)
    },
    close() {
      isClosed = true
      clearInterval(timer)
      for (const socket of goodbye ? packets!.connected() : []) socket.send(goodbye)
      packets?.close()
      for (const { link } of sessions.values()) {
        if (!link) continue
        link.isOver = true
        clearTimeout(link.ackTimer)
      }
      sessions.clear()
    },
  }
}

const isId = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= 100

const isCount = (value: unknown): value is number =>
  Number.isSafeInteger(value) && (value as number) > 0

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

function concat(chunks: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const result = new Uint8Array(chunks.reduce((sum, { length }) => sum + length, 0))
  let offset = 0
  for (const chunk of chunks) {
    result.set(chunk, offset)
    offset += chunk.length
  }
  return result
}

function join(messages: Uint8Array[]): Uint8Array<ArrayBuffer> {
  return concat(
    messages.flatMap((message) => {
      const length = new Uint8Array(4)
      new DataView(length.buffer).setUint32(0, message.length)
      return [length, message]
    }),
  )
}

/** Throws if the lengths don't add up. */
function split(bytes: Uint8Array<ArrayBuffer>): Uint8Array[] {
  const view = new DataView(bytes.buffer)
  const messages: Uint8Array[] = []
  for (let offset = 0; offset < bytes.length;) {
    const end = offset + 4 + view.getUint32(offset)
    if (end > bytes.length) throw new RangeError()
    messages.push(bytes.subarray(offset + 4, end))
    offset = end
  }
  return messages
}
