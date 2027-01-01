import * as Y from 'yjs'
import { toBase64Url } from './encoding'
import { uuid } from './uuid'

/** Raise only for changes that older app versions would misread. */
export const SCHEMA_VERSION = 1

export const MAX_LIST_NAME = 60
export const MAX_NICKNAME = 30
export const MAX_TOPIC = 40
export const MAX_NOTE = 5000

/** When someone did something, and who it was. */
export interface Moment {
  /** Local calendar date, YYYY-MM-DD. */
  date: string
  /** Local time on that day, HH:MM:SS. Missing if an older app version wrote the entry. */
  time?: string
  by: string
}

/** The date is the day of exploring, and the name who ticked. */
export interface ProgressEntry extends Moment {
  done: boolean
  /** Who changed the date later on, and when. */
  edited?: Moment
}

/** A dated entry about an item or a region. Each one is replaced as a whole. */
export interface Note extends Moment {
  pack: string
  /** ID of an item or a region of the pack. These never overlap. */
  subject: string
  /** ID of a topic of the pack, or the name of an own topic. */
  topic: string
  /** Plain text with line breaks. */
  text: string
  /** The latest edit, if there was one. */
  edited?: Moment
}

/** Whether an item or region is being explored for a while. Independent of ticks and notes. */
export interface FocusEntry extends Moment {
  on: boolean
}

export type SharedEntry = ProgressEntry | Note | FocusEntry
export type EntryMap = 'progress' | 'notes' | 'focus'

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
    /** By random ID, so that two people who write at the same time both keep their note. */
    notes: doc.getMap<Note>('notes'),
    focus: doc.getMap<FocusEntry>('focus'),
  }
}

/** The key of ticks and of what is in focus. */
export function progressKey(packId: string, subjectId: string): string {
  return `${packId}/${subjectId}`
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

/** Like `cleanText`, but keeps line breaks. */
export function cleanLines(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return ''
  const lines = value
    // No character is longer than two, and leading spaces don't count.
    .slice(0, 2 * maxLength + 1000)
    .replace(/\r\n?|\p{Zl}|\p{Zp}/gu, '\n')
    // All control characters except for line breaks and tabs.
    .replace(/[^\P{Cc}\n\t]|[\u202a-\u202e\u2066-\u2069]/gu, '')
    .trim()
  return Array.from(lines).slice(0, maxLength).join('').trim()
}

export function readName(doc: Y.Doc): string {
  return cleanText(spaceMaps(doc).meta.get('name'), MAX_LIST_NAME) || 'Unnamed list'
}

/** The day on which the list was created, if it is known. It may be one that can't be right. */
export function readCreated(doc: Y.Doc): string | undefined {
  const created = spaceMaps(doc).meta.get('created')
  return isDate(created) ? created : undefined
}

export function readPackIds(doc: Y.Doc): string[] {
  return [...spaceMaps(doc).packs.keys()]
}

/** All usable progress entries by key. Skips malformed ones, like the functions below. */
export function readProgress(doc: Y.Doc): Map<string, ProgressEntry> {
  return readAll(spaceMaps(doc).progress, ({ done, edited, ...value }) => {
    const moment = readMoment(value)
    if (typeof done !== 'boolean' || !moment) return undefined
    return { done, ...moment, ...(done && readEdit(edited)) }
  })
}

/** What is or was in focus, by key. */
export function readFocus(doc: Y.Doc): Map<string, FocusEntry> {
  return readAll(spaceMaps(doc).focus, ({ on, ...value }) => {
    const moment = readMoment(value)
    return typeof on === 'boolean' && moment ? { on, ...moment } : undefined
  })
}

/** All notes by ID, also about what this app version doesn't know. */
export function readNotes(doc: Y.Doc): Map<string, Note> {
  return readAll(spaceMaps(doc).notes, readNote)
}

function readAll<T>(
  map: Y.Map<T>,
  read: (value: Record<string, unknown>) => T | undefined,
): Map<string, T> {
  const entries = new Map<string, T>()
  map.forEach((value: unknown, key) => {
    const entry = isObject(value) && read(value)
    if (entry) entries.set(key, entry)
  })
  return entries
}

/** Undefined unless the value is a usable note. */
export function readNote(value: unknown): Note | undefined {
  if (!isObject(value)) return undefined
  const { pack, subject, topic, text, edited } = value
  const moment = readMoment(value)
  if (typeof pack !== 'string' || typeof subject !== 'string' || !moment) return undefined
  const note = { topic: cleanText(topic, MAX_TOPIC), text: cleanLines(text, MAX_NOTE) }
  if (!note.topic || !note.text) return undefined
  return { pack, subject, ...note, ...moment, ...readEdit(edited) }
}

/** Nothing without a usable date, as if there was no edit. */
function readEdit(value: unknown): { edited?: Moment } {
  const edited = isObject(value) && readMoment(value)
  return edited ? { edited } : {}
}

/** Undefined without a usable date. */
function readMoment({ date, time, by }: Record<string, unknown>): Moment | undefined {
  if (!isDate(date)) return undefined
  return { date, ...(isTime(time) && { time }), by: cleanText(by, MAX_NICKNAME) }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
}

function isTime(value: unknown): value is string {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(value)
}
