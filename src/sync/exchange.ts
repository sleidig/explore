import * as Y from 'yjs'
import { ImportError, loadChecked, MAX_UPDATE_BYTES } from './envelope'
import { cleanText, isInitialised, MAX_NICKNAME, SCHEMA_VERSION, spaceMaps } from './space'

/** A way to reach other places where the same list is open. Messages arrive whole and in order. */
export interface Transport {
  listen(handlers: TransportHandlers): void
  send(peerId: string, message: Uint8Array<ArrayBuffer>): void
  close(): void
}

export interface TransportHandlers {
  onJoin(peerId: string): void
  onLeave(peerId: string): void
  /** Whatever a peer has sent: nothing about it can be trusted. */
  onMessage(peerId: string, message: unknown): void
}

/** What a device says about itself. */
export interface Identity {
  /** Random, only to recognise other tabs and connections of the same device. */
  device: string
  name: string
}

export type PeerState =
  /** Connected, but we don't have its data yet. */
  | 'new'
  | 'synced'
  | 'newer-app'
  | 'older-app'
  /** Sent something that must not end up in this list. */
  | 'refused'

export interface Peer extends Identity {
  state: PeerState
}

export interface ExchangeOptions {
  spaceId: string
  secret: string
  me: Identity
  onPeersChange?: (peers: Peer[]) => void
  /** Valid changes arrived, but this device could not store them. */
  onSaveError?: (error: unknown) => void
}

/** First byte of every message. */
const HELLO = 0
const STATE_VECTOR = 1
const UPDATE = 2

const MAX_BYTES: Record<number, number> = {
  [HELLO]: 2000,
  // Grows a little with every session in which someone changes something.
  [STATE_VECTOR]: 200_000,
  [UPDATE]: MAX_UPDATE_BYTES,
}
export const MAX_MESSAGE_BYTES = MAX_UPDATE_BYTES + 1

/** How often in a row to ask a peer again after unusable data. */
const MAX_RETRIES = 5

/** Also the origin of the Yjs transactions with changes from this peer. */
class Connection implements Peer {
  state: PeerState = 'new'
  device = ''
  name = ''
  /** What it has, if we couldn't answer yet. */
  unanswered?: Uint8Array | undefined
  /** It has got everything we had, so from now on it needs all changes. */
  wantsUpdates = false
  retries = 0
}

/**
 * True for changes that someone else has made since this device last had the list. False for own
 * ones, also from other tabs, for what comes from storage, and for the first content of a list.
 */
export function isFromOthers({ origin, beforeState }: Y.Transaction, me: Identity): boolean {
  return origin instanceof Connection && origin.device !== me.device && beforeState.size > 0
}

/**
 * Keeps a document in sync with everyone on the other side of a transport, until the document is
 * destroyed or the returned function is called.
 *
 * On joining, both sides greet each other, say what they have, and send what the other one lacks.
 * After that, every change is sent, also if it came from someone else: maybe not all devices can
 * reach each other. This ends by itself, as Yjs reports nothing for changes that it already has.
 */
export function startExchange(doc: Y.Doc, transport: Transport, options: ExchangeOptions) {
  const peers = new Map<string, Connection>()
  let stopped = false

  function report() {
    const all = [...peers.values()].map(({ device, name, state }) => ({ device, name, state }))
    options.onPeersChange?.(all)
  }

  function send(peerId: string, type: number, payload: Uint8Array) {
    transport.send(peerId, toMessage(type, payload))
  }

  const askForUpdates = (peerId: string) => send(peerId, STATE_VECTOR, Y.encodeStateVector(doc))

  function onJoin(peerId: string) {
    peers.set(peerId, new Connection())
    send(peerId, HELLO, encodeHello(options))
  }

  function onLeave(peerId: string) {
    if (peers.delete(peerId)) report()
  }

  function onMessage(peerId: string, message: unknown) {
    const peer = peers.get(peerId)
    if (stopped || !peer || !(message instanceof Uint8Array)) return
    const type = message[0] ?? -1
    const payload = message.subarray(1)
    if (payload.length > (MAX_BYTES[type] ?? -1)) return

    if (type === HELLO) return onHello(peerId, peer, payload)
    if (!peer.device || (peer.state !== 'new' && peer.state !== 'synced')) return
    if (type === STATE_VECTOR) onStateVector(peerId, peer, payload)
    if (type === UPDATE) onUpdate(peerId, peer, payload)
  }

  function onHello(peerId: string, peer: Connection, payload: Uint8Array) {
    const hello = decodeHello(payload)
    if (!hello || peer.device) return
    peer.device = hello.device
    peer.name = hello.name
    if (hello.spaceId !== options.spaceId) peer.state = 'refused'
    else if (hello.schemaVersion > SCHEMA_VERSION) peer.state = 'newer-app'
    else if (hello.schemaVersion < SCHEMA_VERSION) peer.state = 'older-app'
    else askForUpdates(peerId)
    report()
  }

  function onStateVector(peerId: string, peer: Connection, payload: Uint8Array) {
    // While we are waiting for the content ourselves, the answer has to wait too.
    if (!isInitialised(doc)) {
      peer.unanswered = payload
      return
    }
    try {
      send(peerId, UPDATE, Y.encodeStateAsUpdate(doc, payload))
      peer.wantsUpdates = true
    } catch {
      // Not a state vector.
    }
  }

  function answerAll() {
    for (const [peerId, peer] of peers) {
      if (!peer.unanswered) continue
      onStateVector(peerId, peer, peer.unanswered)
      peer.unanswered = undefined
    }
  }

  function onUpdate(peerId: string, peer: Connection, update: Uint8Array) {
    const verdict = judge(doc, update, options)
    if (verdict === 'refuse') {
      peer.state = 'refused'
      return report()
    }
    if (verdict === 'retry') {
      if (peer.retries++ < MAX_RETRIES) askForUpdates(peerId)
      return
    }
    try {
      Y.applyUpdate(doc, update, peer)
    } catch (error) {
      // The update itself has just been checked.
      options.onSaveError?.(error)
      return
    }
    peer.retries = 0
    answerAll()
    if (peer.state === 'synced') return
    peer.state = 'synced'
    report()
  }

  function onChange(update: Uint8Array, origin: unknown) {
    for (const [peerId, peer] of peers) {
      const isUsable = peer.state === 'new' || peer.state === 'synced'
      if (isUsable && peer.wantsUpdates && peer !== origin) send(peerId, UPDATE, update)
    }
  }

  function stop() {
    if (stopped) return
    stopped = true
    doc.off('update', onChange)
    doc.off('destroy', stop)
    peers.clear()
    transport.close()
  }

  doc.on('update', onChange)
  doc.on('destroy', stop)
  transport.listen({ onJoin, onLeave, onMessage })
  return stop
}

function toMessage(type: number, payload: Uint8Array): Uint8Array<ArrayBuffer> {
  const message = new Uint8Array(payload.length + 1)
  message[0] = type
  message.set(payload, 1)
  return message
}

/** Everything someone needs who only listens: a greeting and the whole document. */
export function wholeState(doc: Y.Doc, greeting: Greeting): Uint8Array<ArrayBuffer>[] {
  return [toMessage(HELLO, encodeHello(greeting)), toMessage(UPDATE, Y.encodeStateAsUpdate(doc))]
}

/** Tries an update on a copy first: what is once in a Yjs document can't be taken out again. */
function judge(
  doc: Y.Doc,
  update: Uint8Array,
  { spaceId, secret }: { spaceId: string; secret: string },
): 'accept' | 'retry' | 'refuse' {
  const state = Y.encodeStateAsUpdate(doc)
  if (state.length + update.length > MAX_UPDATE_BYTES) return 'refuse'
  let result: Y.Doc
  try {
    result = loadChecked(isInitialised(doc) ? [state, update] : [update])
  } catch (error) {
    const isDamaged = error instanceof ImportError && error.problem === 'damaged'
    return isDamaged ? 'retry' : 'refuse'
  }
  const [before, after] = [spaceMaps(doc).meta, spaceMaps(result).meta]
  const isSame =
    after.get('spaceId') === spaceId &&
    after.get('secret') === secret &&
    (!isInitialised(doc) || after.get('schemaVersion') === before.get('schemaVersion'))
  return isSame ? 'accept' : 'refuse'
}

type Greeting = Pick<ExchangeOptions, 'spaceId' | 'me'>

function encodeHello({ spaceId, me }: Greeting): Uint8Array {
  const { device, name } = me
  const hello = { schemaVersion: SCHEMA_VERSION, spaceId, device, name }
  return new TextEncoder().encode(JSON.stringify(hello))
}

function decodeHello(payload: Uint8Array) {
  try {
    const value = JSON.parse(new TextDecoder().decode(payload)) as Record<string, unknown> | null
    const { schemaVersion, spaceId, device, name } = value ?? {}
    if (!Number.isInteger(schemaVersion) || typeof device !== 'string' || !device) return null
    return {
      schemaVersion: schemaVersion as number,
      spaceId,
      device: device.slice(0, 100),
      name: cleanText(name, MAX_NICKNAME),
    }
  } catch {
    return null
  }
}
