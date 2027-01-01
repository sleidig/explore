import type * as Y from 'yjs'
import { startExchange, type ExchangeOptions, type Peer, type Transport } from './exchange'
import type { PeerTransport } from './peers'

export type LiveStatus =
  | {
      state:
        | 'connecting'
        | 'waiting'
        | 'offline'
        /** No relay answers, so nobody can be found. */
        | 'unreachable'
        /** Someone is there, but can't be reached: neither directly nor through the relays. */
        | 'blocked'
        | 'update-here'
        | 'update-there'
        | 'refused'
        /** This browser can't do it. */
        | 'failed'
    }
  /** `relayed`: with all of them only through the relays. */
  | { state: 'connected'; names: string[]; unnamed: number; relayed: boolean }

type Transports = Pick<typeof import('./peers'), 'connectPeers' | 'connectRelayed'>

export interface ConnectionOptions extends Pick<ExchangeOptions, 'spaceId' | 'secret' | 'me'> {
  onStatus: (status: LiveStatus) => void
  /** Called when all changes have been exchanged, and again when that ends. */
  onSynced: () => void
  onSaveError: (error: unknown) => void
  /** For tests. */
  loadPeers?: () => Promise<Transports>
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
/** Longer than an attempt takes. Those that fail right after someone has left are about them. */
const ATTEMPT_MS = 30_000
/** Relays that have refused us are only tried again after joining anew. */
const REJOIN_AFTER_MS = 5 * 60_000

const loadPeersModule = () => import('./peers')

/**
 * Keeps a list connected with other devices for as long as it is open, through sleep, network
 * changes and time in the background. Ends with the document or by calling the returned function.
 *
 * Devices sync directly if they can, and otherwise through the relays. For a while it may be both,
 * which does no harm: Yjs ignores what it has already.
 */
export function keepConnected(doc: Y.Doc, options: ConnectionOptions): () => void {
  const { loadPeers = loadPeersModule } = options
  let transport: PeerTransport | null = null
  let stopExchanges: (() => void)[] = []
  /** Raised with every start and end, to notice when loading was overtaken. */
  let attempt = 0
  let stopped = false
  let hasFailed = false
  let direct: Peer[] = []
  let relayed: Peer[] = []
  let failedPeerAt = -Infinity
  let lastReachedAt = -Infinity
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
      const { connectPeers, connectRelayed } = await loadPeers()
      if (stopped || current !== attempt) return
      const peers = connectPeers(options.spaceId, options.secret, () => {
        // While others are connected, it may just be someone who left in the middle of connecting.
        if (current !== attempt || isReaching()) return
        if (Date.now() - lastReachedAt < ATTEMPT_MS) return
        failedPeerAt = Date.now()
        report()
      })
      transport = peers
      const relays = connectRelayed({
        ...options,
        device: options.me.device,
        sockets: peers.sockets,
        isDirect: (device) => synced(direct).some((peer) => peer.device === device),
      })
      // The relays come first, so that they still hear the goodbye when everything ends.
      stopExchanges = [
        exchange(relays, (peers) => (relayed = peers)),
        exchange(peers, (peers) => (direct = peers)),
      ]
    } catch (error) {
      // Only the kind of error: the message could contain the ID of the list.
      console.error('Live sync is not possible', error instanceof Error ? error.name : '')
      if (current === attempt) hasFailed = true
      report()
    }
  }

  function exchange(through: Transport, setPeers: (peers: Peer[]) => void) {
    return startExchange(doc, through, {
      ...options,
      onPeersChange(changed) {
        const wasSynced = others().length
        if (isReaching()) lastReachedAt = Date.now()
        setPeers(changed)
        if (isReaching()) failedPeerAt = -Infinity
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
    direct = []
    relayed = []
    for (const stopExchange of stopExchanges) stopExchange()
    stopExchanges = []
    transport = null
    // Last, as this may lead to another call of this function.
    if (wasSynced) options.onSynced()
  }

  function restart() {
    pause()
    void start()
  }

  /** Without further tabs of this device. */
  const synced = (peers: Peer[]) =>
    peers.filter(({ state, device }) => state === 'synced' && device !== options.me.device)

  /** Synced devices, each one once. */
  function others(): Peer[] {
    const all = [...synced(relayed), ...synced(direct)]
    return [...new Map(all.map((peer) => [peer.device, peer])).values()]
  }

  /** True if messages from someone arrive, even if nobody has the content of the list yet. */
  const isReaching = () => others().length > 0 || relayed.some(({ device }) => device)

  const isReachable = () =>
    transport?.sockets().some(({ readyState }) => readyState === WebSocket.OPEN) ?? false

  function status(): LiveStatus {
    if (!navigator.onLine) return { state: 'offline' }
    if (hasFailed) return { state: 'failed' }
    const connected = others()
    if (connected.length) {
      const names = [...new Set(connected.map(({ name }) => name).filter(Boolean))]
      const unnamed = connected.filter(({ name }) => !name).length
      return { state: 'connected', names, unnamed, relayed: !synced(direct).length }
    }
    const peers = [...direct, ...relayed]
    const has = (state: Peer['state']) => peers.some((peer) => peer.state === state)
    if (has('newer-app')) return { state: 'update-here' }
    if (has('older-app')) return { state: 'update-there' }
    if (has('refused')) return { state: 'refused' }
    if (Date.now() - failedPeerAt < FAILED_PEER_MS) return { state: 'blocked' }
    if (peers.length || isReachable()) return { state: 'waiting' }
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
    const isAlone = !direct.length && !relayed.length
    const isStuck = now - startedAt > REJOIN_AFTER_MS && isAlone && !isReachable()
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
  // Lets others know at once. If the browser brings the page back, `check` connects again.
  window.addEventListener('pagehide', pause, { signal })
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
