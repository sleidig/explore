import { ImportError, isSecret, isSpaceId, readLink } from './envelope'
import { cleanText, MAX_LIST_NAME } from './space'

/** What someone needs to join a list with live sync. The content follows from another device. */
export interface Invite {
  spaceId: string
  secret: string
  name: string
}

/** Short enough for a QR code. `appUrl` is the address of the app without a hash. */
export function toInviteLink({ spaceId, secret, name }: Invite, appUrl: string): string {
  // The secret comes last: it has no punctuation that chat apps could take for the end of the link.
  return `${appUrl}#/join?${new URLSearchParams({ id: spaceId, name, secret })}`
}

/** Null if the text is something else, e.g. a whole list. Throws an ImportError if it is damaged. */
export function readInvite(text: string): Invite | null {
  const params = readLink(text)
  if (!params || params.format !== undefined || params.id === undefined) return null
  const { id, secret } = params
  if (!isSpaceId(id) || !isSecret(secret)) throw new ImportError('damaged')
  return { spaceId: id, secret, name: cleanText(params.name, MAX_LIST_NAME) || 'Unnamed list' }
}
