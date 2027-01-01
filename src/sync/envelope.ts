import * as Y from 'yjs'
import { deflate, fromBase64Url, inflate, toBase64Url, TooBigError } from './encoding'
import { isInitialised, needsNewerApp, readName, SCHEMA_VERSION, spaceMaps } from './space'

const FORMAT = 'explore-list'
/** Raise when older app versions can't read the envelope any more. */
const FORMAT_VERSION = 1

/** Far more than any real list needs. They keep hostile input from freezing the app. */
export const MAX_TEXT_LENGTH = 2_000_000
export const MAX_UPDATE_BYTES = 8_000_000

/** A whole list for a file or link. It includes the secret, so it is also an invite. */
export interface Envelope {
  format: typeof FORMAT
  formatVersion: number
  schemaVersion: number
  spaceId: string
  name: string
  /** Yjs update with the full document: deflate-raw, then base64url. */
  update: string
}

/** A list that was read from a file or link and passed all checks. */
export interface Incoming {
  spaceId: string
  update: Uint8Array
  /** Temporary copy, only for looking at the content. */
  doc: Y.Doc
}

export type ImportProblem = 'unknown-format' | 'damaged' | 'too-big' | 'needs-update'

export class ImportError extends Error {
  readonly problem: ImportProblem
  constructor(problem: ImportProblem) {
    super(problem)
    this.problem = problem
  }
}

export async function toEnvelope(doc: Y.Doc): Promise<Envelope> {
  const { meta } = spaceMaps(doc)
  const update = new Uint8Array(Y.encodeStateAsUpdate(doc))
  return {
    format: FORMAT,
    formatVersion: FORMAT_VERSION,
    schemaVersion: Number(meta.get('schemaVersion')),
    spaceId: String(meta.get('spaceId')),
    name: readName(doc),
    update: toBase64Url(await deflate(update)),
  }
}

export function toFileText(envelope: Envelope): string {
  return JSON.stringify(envelope, null, 2) + '\n'
}

/** `appUrl` is the address of the app without a hash. */
export function toLink(envelope: Envelope, appUrl: string): string {
  // `update` comes last: if a messenger cuts the link off, the rest can still be read.
  const { format, formatVersion, schemaVersion, spaceId, name, update } = envelope
  const params = new URLSearchParams({
    format,
    formatVersion: String(formatVersion),
    schemaVersion: String(schemaVersion),
    spaceId,
    name,
    update,
  })
  return `${appUrl}#/join?${params}`
}

/** Accepts the text of an exported file, a link, or a message that contains a link. */
export async function readImport(text: string): Promise<Incoming> {
  if (text.length > MAX_TEXT_LENGTH) throw new ImportError('too-big')
  const { spaceId, update: encoded } = checkEnvelope(parse(text))

  const update = await decode(encoded)
  const doc = loadChecked([update])
  if (spaceMaps(doc).meta.get('spaceId') !== spaceId) throw new ImportError('damaged')
  return { spaceId, update, doc }
}

/** Loads updates into a temporary document. Throws an ImportError unless they make up a whole list. */
export function loadChecked(updates: Uint8Array[]): Y.Doc {
  const doc = new Y.Doc()
  try {
    for (const update of updates) Y.applyUpdate(doc, update)
  } catch {
    throw new ImportError('damaged')
  }
  // Yjs keeps parts that refer to missing data for later. A whole list has none.
  if (doc.store.pendingStructs || doc.store.pendingDs) throw new ImportError('damaged')
  if (needsNewerApp(doc)) throw new ImportError('needs-update')
  if (!isInitialised(doc) || !readSecret(doc)) throw new ImportError('damaged')
  return doc
}

export function readSecret(doc: Y.Doc): string | undefined {
  const secret: unknown = spaceMaps(doc).meta.get('secret')
  return isSecret(secret) ? secret : undefined
}

export function isSecret(value: unknown): value is string {
  return typeof value === 'string' && /^[\w-]{16,100}$/.test(value)
}

/** The ID ends up in the database name and the address. */
export function isSpaceId(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value)
}

/** The parameters of the first link to this app in a text. */
export function readLink(text: string): Record<string, string> | null {
  const query = /#\/join\?([^\s<>"]+)/.exec(text)?.[1]
  // Chat texts may put punctuation right after a link.
  return query ? Object.fromEntries(new URLSearchParams(query.replace(/[^\w-]+$/, ''))) : null
}

function parse(text: string): Record<string, unknown> {
  const link = readLink(text)
  if (link) return link
  try {
    const value: unknown = JSON.parse(text.replace(/^\uFEFF/, ''))
    if (typeof value === 'object' && value !== null) return value as Record<string, unknown>
  } catch {
    if (text.includes(`"${FORMAT}"`)) throw new ImportError('damaged')
  }
  throw new ImportError('unknown-format')
}

function checkEnvelope(input: Record<string, unknown>): { spaceId: string; update: string } {
  if (input.format !== FORMAT) throw new ImportError('unknown-format')
  // Versions first: a newer format may look different in every other way.
  const formatVersion = Number(input.formatVersion)
  const schemaVersion = Number(input.schemaVersion)
  if (formatVersion > FORMAT_VERSION || schemaVersion > SCHEMA_VERSION) {
    throw new ImportError('needs-update')
  }
  const { spaceId, update } = input
  if (!(formatVersion >= 1 && schemaVersion >= 1)) throw new ImportError('damaged')
  if (!isSpaceId(spaceId)) throw new ImportError('damaged')
  if (typeof update !== 'string' || !update) throw new ImportError('damaged')
  return { spaceId, update }
}

async function decode(encoded: string): Promise<Uint8Array> {
  try {
    return await inflate(fromBase64Url(encoded), MAX_UPDATE_BYTES)
  } catch (error) {
    throw new ImportError(error instanceof TooBigError ? 'too-big' : 'damaged')
  }
}
