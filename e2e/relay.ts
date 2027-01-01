import type { AddressInfo } from 'node:net'
import { WebSocketServer, type WebSocket } from 'ws'

interface Filter {
  kinds?: number[]
  '#x'?: string[]
}
interface NostrEvent {
  id: string
  kind: number
  tags: string[][]
  content: string
}

/**
 * The part of a Nostr relay that live sync needs: passes events on to whoever has subscribed to
 * their topic. It checks and stores nothing, so don't use it for anything but tests.
 */
export async function startRelay(port = 0) {
  const server = new WebSocketServer({ port, host: '127.0.0.1' })
  await new Promise((resolve) => server.once('listening', resolve))
  const subscriptions = new Map<WebSocket, Map<string, Filter[]>>()
  let connections = 0
  let messages = 0
  const peerIds = new Set<string>()
  const relayed: number[] = []

  server.on('connection', (socket) => {
    connections++
    const own = new Map<string, Filter[]>()
    subscriptions.set(socket, own)
    const reply = (...parts: unknown[]) => socket.send(JSON.stringify(parts))
    socket.on('close', () => subscriptions.delete(socket))
    socket.on('message', (data) => {
      messages++
      const [type, first, ...rest] = JSON.parse(String(data)) as [string, unknown, ...unknown[]]
      if (type === 'REQ') {
        own.set(String(first), rest as Filter[])
        reply('EOSE', first)
      } else if (type === 'CLOSE') {
        own.delete(String(first))
      } else if (type === 'EVENT') {
        const event = first as NostrEvent
        reply('OK', event.id, true, '')
        // Requests to connect directly are JSON, and everything else is encrypted.
        if (event.content.startsWith('{')) {
          peerIds.add((JSON.parse(event.content) as { peerId: string }).peerId)
        } else relayed.push(event.content.length)
        for (const [receiver, all] of subscriptions) {
          for (const [id, filters] of all) {
            if (filters.some((filter) => matches(filter, event))) {
              receiver.send(JSON.stringify(['EVENT', id, event]))
            }
          }
        }
      }
    })
  })

  return {
    url: `ws://localhost:${(server.address() as AddressInfo).port}`,
    /** Devices connected right now. */
    connected: () => server.clients.size,
    /** Everything so far. */
    traffic: () => ({ connections, messages }),
    /** The IDs under which devices have appeared so far. */
    peerIds: () => [...peerIds],
    /** The sizes of all packets that went through the relay instead of a direct connection. */
    relayed: () => [...relayed],
    async stop() {
      for (const client of server.clients) client.terminate()
      await new Promise((resolve) => server.close(resolve))
    },
  }
}

export type Relay = Awaited<ReturnType<typeof startRelay>>

function matches(filter: Filter, { kind, tags }: NostrEvent): boolean {
  const topics = tags.filter(([name]) => name === 'x').map(([, value]) => value)
  return (
    (filter.kinds?.includes(kind) ?? true) &&
    (filter['#x']?.some((topic) => topics.includes(topic)) ?? true)
  )
}
