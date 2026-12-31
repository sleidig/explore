import type { Status } from '@/stores/progress'

export const statusText: Record<Status, string> = {
  loading: 'Loading…',
  slow: 'Still loading. If this takes longer, close other tabs with this app and reopen it.',
  ready: 'Saved on this device only',
  missing: 'This list is no longer stored on this device. Import it again from a file or link.',
  'needs-update': 'This list was saved by a newer version. Please update the app.',
  'storage-error': 'This browser blocks storage, so nothing can be saved.',
  'save-error': 'The last change could not be saved. Please reopen the app.',
}
