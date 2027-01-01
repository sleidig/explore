import type * as Y from 'yjs'
import { wholeState, type Identity, type Transport } from './exchange'
import { uuid } from './uuid'

interface TabMessage {
  from: string
  /** Everyone, if missing. */
  to?: string
  type: 'join' | 'here' | 'leave' | 'data'
  data?: Uint8Array<ArrayBuffer>
}

const openChannel = (spaceId: string) => new BroadcastChannel(`explore:${spaceId}`)

/** Reaches the other tabs of this browser that show the same list. */
export function connectTabs(spaceId: string): Transport {
  const channel = openChannel(spaceId)
  const id = uuid()
  const known = new Set<string>()
  const post = (message: Omit<TabMessage, 'from'>) => channel.postMessage({ ...message, from: id })

  // A page that the browser brings back after "back" or "forward" may have missed something.
  const rejoin = (event: PageTransitionEvent) => {
    if (event.persisted) post({ type: 'join' })
  }

  return {
    listen({ onJoin, onLeave, onMessage }) {
      function forget(tab: string) {
        if (known.delete(tab)) onLeave(tab)
      }
      function welcome(tab: string) {
        forget(tab)
        known.add(tab)
        onJoin(tab)
      }
      channel.onmessage = ({ data: message }: MessageEvent<TabMessage>) => {
        const { from, to, type, data } = message
        if (to !== undefined && to !== id) return
        if (type === 'join') {
          post({ type: 'here', to: from })
          welcome(from)
        } else if (type === 'here') welcome(from)
        else if (type === 'leave') forget(from)
        else onMessage(from, data)
      }
      window.addEventListener('pageshow', rejoin)
      post({ type: 'join' })
    },
    send: (to, data) => post({ type: 'data', to, data }),
    close() {
      window.removeEventListener('pageshow', rejoin)
      post({ type: 'leave' })
      channel.close()
    },
  }
}

/** Passes on what was changed in a document that is only opened for a moment. */
export function tellTabs(doc: Y.Doc, spaceId: string, me: Identity) {
  const channel = openChannel(spaceId)
  const post = (message: Partial<TabMessage>) => channel.postMessage({ ...message, from })
  const from = uuid()
  post({ type: 'join' })
  for (const data of wholeState(doc, { spaceId, me })) post({ type: 'data', data })
  post({ type: 'leave' })
  channel.close()
}
