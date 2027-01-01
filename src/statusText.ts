import { formatDay, formatMoment, plural } from '@/format'
import type { Status } from '@/stores/progress'
import type { Space } from '@/stores/spaces'
import type { LiveStatus } from '@/sync/connection'
import type { Note, ProgressEntry } from '@/sync/space'

export const statusText: Record<Status, string> = {
  loading: 'Loading…',
  slow: 'Still loading. If this takes longer, close other tabs with this app and reopen it.',
  ready: 'Saved on this device only',
  waiting: 'Not here yet',
  missing: 'This list is no longer stored on this device. Import it again from a file or link.',
  'needs-update': 'This list was saved by a newer version. Please update the app.',
  'storage-error': 'This browser blocks storage, so nothing can be saved.',
  'save-error': 'The last change could not be saved. Please reopen the app.',
}

const liveText: Record<Exclude<LiveStatus['state'], 'connected'>, string> = {
  connecting: 'Connecting…',
  waiting: 'Waiting for others to open this list.',
  offline: 'Offline. Changes are sent later.',
  unreachable: 'Can’t look for others right now. Trying again…',
  blocked:
    'Someone is there, but your devices can’t connect. Update the app on both, try the same Wi-Fi, or send the list as a file.',
  'update-here': 'Someone has a newer version of this app. Please update yours to sync.',
  'update-there': 'Someone has an older version of this app and needs to update it.',
  refused: 'Someone sent data that doesn’t fit this list. It was ignored.',
  failed: 'Live sync doesn’t work here. Please reopen the app, or send the list as a file.',
}

/** "Explored 31 Dec 2026 by Alex" */
export function exploredText(entry: ProgressEntry | undefined): string | undefined {
  if (!entry?.done) return undefined
  return `Explored ${formatDay(entry.date)}${entry.by && ` by ${entry.by}`}`
}

/** "31 Dec 2026 by Alex · edited 2 Jan 2027 by Kim", without what doesn't differ */
export function noteText({ date, by, edited }: Note): string {
  const written = `${formatDay(date)}${by && ` by ${by}`}`
  const day = edited && edited.date !== date ? ` ${formatDay(edited.date)}` : ''
  const editor = edited?.by && edited.by !== by ? ` by ${edited.by}` : ''
  return day || editor ? `${written} · edited${day}${editor}` : written
}

/** Where the changes of a list go. `status` is null while the list isn't open. */
export function syncText(status: LiveStatus | null, space: Space | undefined): string {
  if (status?.state === 'connected') {
    return `Connected with ${connectedWith(status)}${status.relayed ? ' through a server' : ''}`
  }
  const lastSynced = space?.lastSynced ? `Last synced ${formatMoment(space.lastSynced)}.` : ''
  if (space?.live === undefined) return statusText.ready
  const text = !space.live ? 'Live sync is off.' : status ? liveText[status.state] : ''
  return [text, lastSynced].filter(Boolean).join(' ')
}

function connectedWith({ names, unnamed }: LiveStatus & { state: 'connected' }): string {
  if (!names.length) return plural(unnamed, 'other device')
  const parts = unnamed ? [...names, plural(unnamed, 'other device')] : names
  return new Intl.ListFormat('en-GB').format(parts)
}
