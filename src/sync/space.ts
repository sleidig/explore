import * as Y from 'yjs'
import { toBase64Url } from './encoding'
import { uuid } from './uuid'

/** Raise only for changes that older app versions would misread. */
export const SCHEMA_VERSION = 1

export const MAX_LIST_NAME = 60
export const MAX_NICKNAME = 30

export interface ProgressEntry {
  done: boolean
  /** Local calendar date, YYYY-MM-DD. */
  date: string
  /** Local time on that day, HH:MM:SS. Missing if an older app version wrote the entry. */
  time?: string
  by: string
}

/**
 * Typed access to the shared Yjs document of one space (layout: see README, "Progress store").
 * The types only describe what this app writes. Documents also come from other people, so read
 * them with the functions below, which cope with anything.
 */
export function spaceMaps(doc: Y.Doc) {
  return {
    meta: doc.getMap<string | number>('meta'),
    packs: doc.getMap<true>('packs'),
    progress: doc.getMap<ProgressEntry>('progress'),
  }
}

export function progressKey(packId: string, itemId: string): string {
  return `${packId}/${itemId}`
}

/** Call only when creating a space, never as a default for a joined one. */
export function initSpace(doc: Y.Doc, name: string, packIds: string[], today: string): string {
  const { meta, packs } = spaceMaps(doc)
  const spaceId = uuid()
  doc.transact(() => {
    meta.set('schemaVersion', SCHEMA_VERSION)
    meta.set('spaceId', spaceId)
    // Lets devices find each other for live sync. Whoever has it can join, so never log it.
    meta.set('secret', toBase64Url(crypto.getRandomValues(new Uint8Array(16))))
    meta.set('name', cleanText(name, MAX_LIST_NAME))
    meta.set('created', today)
    for (const id of packIds) packs.set(id, true)
  })
  return spaceId
}

export function isInitialised(doc: Y.Doc): boolean {
  return spaceMaps(doc).meta.has('schemaVersion')
}

/** True if a newer app version wrote this document in a way we can't safely edit. */
export function needsNewerApp(doc: Y.Doc): boolean {
  return Number(spaceMaps(doc).meta.get('schemaVersion') ?? 0) > SCHEMA_VERSION
}

/** One line of limited length, without characters that could garble the text around it. */
export function cleanText(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return ''
  const line = value
    // Longer than any allowed text, but short enough to process quickly.
    .slice(0, 1000)
    .replace(/[\p{Cc}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]+/gu, ' ')
    .trim()
  return Array.from(line).slice(0, maxLength).join('').trim()
}

export function readName(doc: Y.Doc): string {
  return cleanText(spaceMaps(doc).meta.get('name'), MAX_LIST_NAME) || 'Unnamed list'
}

export function readPackIds(doc: Y.Doc): string[] {
  return [...spaceMaps(doc).packs.keys()]
}

/** All usable progress entries by key. Skips malformed ones. */
export function readProgress(doc: Y.Doc): Map<string, ProgressEntry> {
  const entries = new Map<string, ProgressEntry>()
  spaceMaps(doc).progress.forEach((value: unknown, key) => {
    const entry = readEntry(value)
    if (entry) entries.set(key, entry)
  })
  return entries
}

function readEntry(value: unknown): ProgressEntry | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const { done, date, time, by } = value as Record<string, unknown>
  if (typeof done !== 'boolean') return undefined
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return undefined
  return { done, date, ...(isTime(time) && { time }), by: cleanText(by, MAX_NICKNAME) }
}

function isTime(value: unknown): value is string {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(value)
}
