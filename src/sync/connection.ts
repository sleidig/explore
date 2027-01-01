import type * as Y from 'yjs'
import { startExchange, type ExchangeOptions, type Peer } from './exchange'
import type { PeerTransport } from './peers'

export type LiveStatus =
  | {
      state:
        | 'connecting'
        | 'waiting'
        | 'offline'
        /** No relay answers, so nobody can be found. */
        | 'unreachable'
        /** Someone is there, but a direct connection isn't possible. */
        | 'blocked'
        | 'update-here'
        | 'update-there'
        | 'refused'
        /** This browser can't do it. */
        | 'failed'
    }
  | { state: 'connected'; names: string[]; unnamed: number }

type ConnectPeers = typeof import('./peers').connectPeers

export interface ConnectionOptions extends Pick<ExchangeOptions, 'spaceId' | 'secret' | 'me'> {
  onStatus: (status: LiveStatus) => void
  /** Called when all changes have been exchanged, and again when that ends. */
  onSynced: () => void
  onSaveError: (error: unknown) => void
  /** For tests. */
  loadPeers?: () => Promise<ConnectPeers>
}

const CHECK_MS = 2000
/** A longer gap between two checks means that the device was asleep. Its connections are dead then. */
const ASLEEP_AFTER_MS = 20_000
/**
 * How long to stay connected in the background: saves battery, but leaves time to send an invite
 * with another app while this one lets the friend in.
 */
export const BACKGROUND_MS = 5 * 60_000
const UNREACHABLE_AFTER_MS = 10_000
/** A failed attempt says little after a while: maybe that person has left. */
const FAILED_PEER_MS = 2 * 60_000
/** Relays that have refused us are only tried again after joining anew. */
const REJOIN_AFTER_MS = 5 * 60_000

const loadPeersModule = async () => (await import('./peers')).connectPeers

/**
 * Keeps a list connected with other devices for as long as it is open, through sleep, network
 * changes and time in the background. Ends with the document or by calling the returned function.
 */
export function keepConnected(doc: Y.Doc, options: ConnectionOptions): () => void {
  const { loadPeers = loadPeersModule } = options
  let transport: PeerTransport | null = null
  let stopExchange: (() => void) | null = null
  /** Raised with every start and end, to notice when loading was overtaken. */
  let attempt = 0
  let stopped = false
  let hasFailed = false
  let peers: Peer[] = []
  let failedPeerAt = -Infinity
  /** Null while not connected on purpose: in the background or offline. */
  let startedAt: number | null = null
  let lastCheck = Date.now()
  let hiddenSince = document.hidden ? Date.now() : null
  let latest = ''

  async function start() {
    if (stopped || startedAt !== null || !navigator.onLine) return report()
    const current = ++attempt
    startedAt = lastCheck = Date.now()
    hasFailed = false
    failedPeerAt = -Infinity
    report()
    try {
      const connectPeers = await loadPeers()
      if (stopped || current !== attempt) return
      transport = connectPeers(options.spaceId, options.secret, () => {
        // While others are connected, it may just be someone who left in the middle of connecting.
        if (current !== attempt || others().length) return
        failedPeerAt = Date.now()
        report()
      })
    } catch (error) {
      // Only the kind of error: the message could contain the ID of the list.
      console.error('Live sync is not possible', error instanceof Error ? error.name : '')
      if (current === attempt) hasFailed = true
      return report()
    }
    stopExchange = startExchange(doc, transport, {
      ...options,
      onPeersChange(changed) {
        const wasSynced = others().length
        peers = changed
        if (others().length !== wasSynced) options.onSynced()
        report()
      },
    })
  }

  function pause() {
    if (startedAt === null) return
    const wasSynced = others().length > 0
    attempt++
    startedAt = null
    peers = []
    stopExchange?.()
    stopExchange = null
    transport = null
    // Last, as this may lead to another call of this function.
    if (wasSynced) options.onSynced()
  }

  function restart() {
    pause()
    void start()
  }

  /** Synced devices, without further tabs of this one. */
  function others(): Peer[] {
    const byDevice = new Map(
      peers
        .filter(({ state, device }) => state === 'synced' && device !== options.me.device)
        .map((peer) => [peer.device, peer]),
    )
    return [...byDevice.values()]
  }

  function status(): LiveStatus {
    if (!navigator.onLine) return { state: 'offline' }
    if (hasFailed) return { state: 'failed' }
    const synced = others()
    if (synced.length) {
      const names = [...new Set(synced.map(({ name }) => name).filter(Boolean))]
      return { state: 'connected', names, unnamed: synced.filter(({ name }) => !name).length }
    }
    const has = (state: Peer['state']) => peers.some((peer) => peer.state === state)
    if (has('newer-app')) return { state: 'update-here' }
    if (has('older-app')) return { state: 'update-there' }
    if (has('refused')) return { state: 'refused' }
    if (Date.now() - failedPeerAt < FAILED_PEER_MS) return { state: 'blocked' }
    if (peers.length || transport?.isReachable()) return { state: 'waiting' }
    const isLate = Date.now() - (startedAt ?? Infinity) > UNREACHABLE_AFTER_MS
    return { state: isLate ? 'unreachable' : 'connecting' }
  }

  function report() {
    if (stopped) return
    const current = status()
    const text = JSON.stringify(current)
    if (text === latest) return
    latest = text
    options.onStatus(current)
  }

  function check() {
    const now = Date.now()
    const wasAsleep = now - lastCheck > ASLEEP_AFTER_MS
    lastCheck = now
    if (hiddenSince !== null) {
      if (wasAsleep || now - hiddenSince > BACKGROUND_MS) pause()
      return
    }
    if (startedAt === null) return void start()
    const isStuck = now - startedAt > REJOIN_AFTER_MS && !peers.length && !transport?.isReachable()
    if (wasAsleep || (isStuck && !hasFailed)) restart()
    else report()
  }

  const listeners = new AbortController()
  const { signal } = listeners
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) {
        hiddenSince = Date.now()
        // The browser may end the page at any time now.
        if (others().length) options.onSynced()
      } else {
        hiddenSince = null
        check()
      }
    },
    { signal },
  )
  window.addEventListener('online', restart, { signal })
  window.addEventListener(
    'offline',
    () => {
      pause()
      report()
    },
    { signal },
  )
  watchNetworkType(restart, signal)
  const timer = setInterval(check, CHECK_MS)

  function stop() {
    if (stopped) return
    stopped = true
    clearInterval(timer)
    listeners.abort()
    doc.off('destroy', stop)
    pause()
  }
  doc.on('destroy', stop)
  void start()
  return stop
}

/** Switching between Wi-Fi and mobile data ends connections, but without an event of its own. */
function watchNetworkType(onChange: () => void, signal: AbortSignal) {
  // Not in all browsers. It also reports changes of speed, so compare the type.
  const { connection } = navigator as { connection?: EventTarget & { type?: string } }
  let type = connection?.type
  connection?.addEventListener(
    'change',
    () => {
      if (connection.type === type) return
      type = connection.type
      onChange()
    },
    { signal },
  )
}
