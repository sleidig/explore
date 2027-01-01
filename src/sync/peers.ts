import { clearUserIdentity, getRelaySockets, joinRoom } from 'trystero'
import { MAX_MESSAGE_BYTES, type Transport } from './exchange'

// Load this file only when it is needed: Trystero is large.
export { connectRelayed } from './relayed'

/**
 * Public Nostr relays through which devices find each other, and sync if there is no direct way. All
 * of them see the same requests, so one that both devices can reach is enough. Two devices only meet
 * on relays that both use: never replace all of them at once, as people don't update the app at the
 * same time.
 */
const RELAYS = [
  'wss://nos.lol',
  'wss://relay.primal.net',
  'wss://relay.snort.social',
  'wss://nostr.azzamo.net',
  'wss://nostr.bitcoiner.social',
  'wss://nostr.sathoarder.com',
]

const APP_ID = 'explore-checklists'
const SETTINGS_KEY = 'explore:live'

/** Overrides for tests, or for using an own relay (see README, "Development"). */
interface Settings {
  relays?: string[]
  iceServers?: RTCIceServer[]
}

function readSettings(): Settings {
  try {
    return (JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') as Settings | null) ?? {}
  } catch {
    console.error(`Could not read ${SETTINGS_KEY}`)
    return {}
  }
}

export interface PeerTransport extends Transport {
  /** The connections to the relays. */
  sockets(): WebSocket[]
}

/** Connects directly with the other devices that have this list open. */
export function connectPeers(
  spaceId: string,
  secret: string,
  /** Someone is there, but no direct connection could be made. */
  onFailedPeer: () => void,
): PeerTransport {
  const { relays, iceServers } = readSettings()
  // Join under a new ID each time. With the old one, late messages about the previous connection would
  // be taken for current ones when a list is closed and opened again, and block the new connection.
  // (This also creates an empty database of Trystero.)
  void clearUserIdentity(APP_ID).catch(() => {})
  const room = joinRoom(
    {
      appId: APP_ID,
      password: secret,
      // Trystero's own user IDs would stay the same over time and across lists.
      identity: 'none',
      maxReceiveBytes: MAX_MESSAGE_BYTES * 2,
      relayConfig: { urls: relays ?? RELAYS, warnOnRelayFailure: false },
      ...(iceServers && { rtcConfig: { iceServers } }),
    },
    spaceId,
  )
  const action = room.makeAction<Uint8Array>('sync')
  // Large messages are sent in parts, and a small one must not overtake them.
  const queues = new Map<string, Promise<void>>()

  return {
    listen({ onJoin, onLeave, onMessage }) {
      action.onReceive(({ byteLength }) => byteLength <= MAX_MESSAGE_BYTES)
      action.onMessage((message, { peerId }) => onMessage(peerId, message))
      room.onPeerLeave(({ peerId }) => {
        queues.delete(peerId)
        onLeave(peerId)
      })
      room.onError(({ code }) => {
        // The other errors are about strangers, or about relays (see `sockets`).
        if (code === 'peer-connect-failed' || code === 'handshake-failed') onFailedPeer()
      })
      room.onPeerJoin(({ peerId }) => onJoin(peerId), { replay: true })
    },
    send(peerId, message) {
      const send = () => action.send(message, { target: peerId }).catch(() => {})
      queues.set(peerId, (queues.get(peerId) ?? Promise.resolve()).then(send))
    },
    sockets: () => Object.values(getRelaySockets()),
    close() {
      queues.clear()
      void room.leave().catch(() => {})
    },
  }
}
