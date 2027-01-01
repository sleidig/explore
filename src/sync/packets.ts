import { schnorr } from '@noble/secp256k1'
import { fromBase64Url, toBase64Url } from './encoding'

/** Part of all keys, so versions that can't understand each other don't even meet. */
const VERSION = 'explore-relayed/1'
/** From the range of kinds that relays pass on without storing them. */
const KIND = 24_815
/** Relays accept events of about 64 KB. */
const MAX_CONTENT_LENGTH = 60_000
/** How long to leave a relay alone that has ended our subscription. */
const REFUSED_MS = 60_000

const utf8 = new TextEncoder()

/** Nothing about the header can be trusted, other than that the sender knows the list's secret. */
export interface Packet {
  header: Record<string, unknown>
  data: Uint8Array<ArrayBuffer>
}

/**
 * Sends packets to everyone who knows the secret of a list, through relays that are connected
 * already. All a relay can read is a topic and a sender that are random to it. Packets may get lost,
 * arrive several times or out of order, and a relay can also repeat old ones.
 */
export async function openPackets(
  { spaceId, secret }: { spaceId: string; secret: string },
  /** They are replaced when a connection is lost. */
  sockets: () => WebSocket[],
  onPacket: (packet: Packet, from: WebSocket) => void,
) {
  const { topic, key } = await deriveKeys(spaceId, secret)
  const additionalData = utf8.encode(`${VERSION} ${topic}`)
  // New each time, so that it says nothing about the device.
  const signer = schnorr.keygen()
  const subscriptionId = toHex(crypto.getRandomValues(new Uint8Array(16)))
  const listeners = new AbortController()
  /** Relays that we listen on, and when one of them has refused that, or 0. */
  const subscriptions = new Map<WebSocket, number>()

  const open = () => sockets().filter(({ readyState }) => readyState === WebSocket.OPEN)
  const connected = () => open().filter((socket) => subscriptions.get(socket) === 0)

  /** Encrypts and signs a packet. The result can be sent through several relays. */
  async function seal(header: object, data = new Uint8Array()): Promise<string> {
    const head = utf8.encode(JSON.stringify(header))
    const plain = new Uint8Array(2 + head.length + data.length)
    new DataView(plain.buffer).setUint16(0, head.length)
    plain.set(head, 2)
    plain.set(data, 2 + head.length)
    const iv = crypto.getRandomValues(new Uint8Array(12))
    const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData }, key, plain)
    const content = new Uint8Array(iv.length + sealed.byteLength)
    content.set(iv)
    content.set(new Uint8Array(sealed), iv.length)
    return toEvent(topic, toBase64Url(content), signer)
  }

  async function read(content: string, from: WebSocket) {
    try {
      const bytes = fromBase64Url(content)
      const sealed = bytes.subarray(12)
      const algorithm = { name: 'AES-GCM', iv: bytes.subarray(0, 12), additionalData }
      const plain = new Uint8Array(await crypto.subtle.decrypt(algorithm, key, sealed))
      const start = 2 + new DataView(plain.buffer).getUint16(0)
      const header: unknown = JSON.parse(new TextDecoder().decode(plain.subarray(2, start)))
      if (listeners.signal.aborted || typeof header !== 'object' || !header) return
      onPacket({ header: header as Packet['header'], data: plain.subarray(start) }, from)
    } catch {
      // Not from anyone on this list, or damaged.
    }
  }

  function onMessage(socket: WebSocket, text: unknown) {
    // Most messages are about finding each other, and not for us.
    if (typeof text !== 'string' || !text.includes(subscriptionId)) return
    let message: unknown
    try {
      message = JSON.parse(text)
    } catch {
      return
    }
    const [type, id, event] = Array.isArray(message) ? (message as unknown[]) : []
    if (id !== subscriptionId) return
    if (type === 'CLOSED') subscriptions.set(socket, Date.now())
    const content = type === 'EVENT' && (event as { content?: unknown } | null)?.content
    if (typeof content !== 'string' || content.length > MAX_CONTENT_LENGTH) return
    void read(content, socket)
  }

  return {
    seal,
    /** Listens on relays that have been connected since the last call, and returns these. */
    subscribe(): WebSocket[] {
      const current = open()
      for (const socket of subscriptions.keys()) {
        if (!current.includes(socket)) subscriptions.delete(socket)
      }
      const added = current.filter((socket) => {
        const refusedAt = subscriptions.get(socket)
        return refusedAt === undefined || (refusedAt > 0 && Date.now() - refusedAt > REFUSED_MS)
      })
      for (const socket of added) {
        if (!subscriptions.has(socket)) {
          const { signal } = listeners
          socket.addEventListener('message', ({ data }) => onMessage(socket, data), { signal })
        }
        subscriptions.set(socket, 0)
        // No old packets: they are about connections that have ended.
        const filter = { kinds: [KIND], '#x': [topic], limit: 0 }
        socket.send(JSON.stringify(['REQ', subscriptionId, filter]))
      }
      return added
    },
    connected,
    /** True while something is still waiting to leave this device. */
    isBusy: () => connected().some(({ bufferedAmount }) => bufferedAmount > 0),
    close() {
      listeners.abort()
      for (const socket of connected()) socket.send(JSON.stringify(['CLOSE', subscriptionId]))
      subscriptions.clear()
    },
  }
}

export type Packets = Awaited<ReturnType<typeof openPackets>>

/** Without the secret, nobody can tell which list the topic belongs to. */
async function deriveKeys(spaceId: string, secret: string) {
  const { subtle } = crypto
  const source = await subtle.importKey('raw', utf8.encode(secret), 'HKDF', false, [
    'deriveBits',
    'deriveKey',
  ])
  const hkdf = (use: string) => ({
    name: 'HKDF',
    hash: 'SHA-256',
    salt: utf8.encode(spaceId),
    info: utf8.encode(`${VERSION} ${use}`),
  })
  const aes = { name: 'AES-GCM', length: 256 }
  const [topic, key] = await Promise.all([
    subtle.deriveBits(hkdf('topic'), source, 256),
    subtle.deriveKey(hkdf('key'), source, aes, false, ['encrypt', 'decrypt']),
  ])
  return { topic: toHex(new Uint8Array(topic)), key }
}

async function toEvent(
  topic: string,
  content: string,
  { secretKey, publicKey }: ReturnType<typeof schnorr.keygen>,
): Promise<string> {
  const pubkey = toHex(publicKey)
  const createdAt = Math.floor(Date.now() / 1000)
  const tags = [['x', topic]]
  const signed = utf8.encode(JSON.stringify([0, pubkey, createdAt, KIND, tags, content]))
  const id = new Uint8Array(await crypto.subtle.digest('SHA-256', signed))
  const sig = toHex(await schnorr.signAsync(id, secretKey))
  const event = { id: toHex(id), pubkey, created_at: createdAt, kind: KIND, tags, content, sig }
  return JSON.stringify(['EVENT', event])
}

const toHex = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
