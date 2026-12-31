import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import { deflate, fromBase64Url, inflate, toBase64Url } from '../encoding'
import {
  ImportError,
  MAX_TEXT_LENGTH,
  MAX_UPDATE_BYTES,
  readImport,
  toEnvelope,
  toFileText,
  toLink,
  type Envelope,
  type ImportProblem,
} from '../envelope'
import { initSpace, readProgress, SCHEMA_VERSION, spaceMaps } from '../space'

function createDoc(name = 'Ours & “theirs” + 100% 🚇') {
  const doc = new Y.Doc()
  initSpace(doc, name, ['pack'], '2026-12-31')
  for (let i = 0; i < 50; i++) {
    const date = `2026-12-${String((i % 28) + 1).padStart(2, '0')}`
    spaceMaps(doc).progress.set(`pack/item-${i * i}`, { done: true, date, by: 'Alex' })
  }
  return doc
}

const failure = (problem: ImportProblem) => new ImportError(problem)
const APP = 'https://example.org/app/'

it('encodes bytes as base64url', () => {
  const bytes = Uint8Array.from({ length: 100_000 }, (_, i) => (i * 7 + (i >> 8)) % 256)
  const text = toBase64Url(bytes)
  expect(text).toMatch(/^[\w-]+$/)
  expect(fromBase64Url(text)).toEqual(bytes)
})

it('stops decompressing at the limit', async () => {
  const zeros = await deflate(new Uint8Array(1_000_000))
  expect(zeros.length).toBeLessThan(2000)
  await expect(inflate(zeros, 999_999)).rejects.toThrow()
  expect(await inflate(zeros, 1_000_000)).toHaveLength(1_000_000)
})

describe('readImport', () => {
  it('restores the whole list from a file and from a link', async () => {
    const doc = createDoc()
    const envelope = await toEnvelope(doc)
    const link = toLink(envelope, APP)
    expect(link).toMatch(/^https:\/\/example\.org\/app\/#\/join\?[!-~]+$/)
    for (const text of [
      toFileText(envelope),
      '\uFEFF' + toFileText(envelope).replaceAll('\n', '\r\n'),
      link,
      link.slice(APP.length),
      `Join my list: ${link}.`,
      `<${link}>\nSee you!`,
    ]) {
      const incoming = await readImport(text)
      expect(spaceMaps(incoming.doc).meta.toJSON()).toEqual(spaceMaps(doc).meta.toJSON())
      expect(readProgress(incoming.doc)).toEqual(readProgress(doc))
    }
  })

  it.each(['', 'hello', '{', '{}', '[]', 'null', '42', '{"format":"other"}', '#/join?a=b', APP])(
    'does not recognise %j',
    (text) => expect(readImport(text)).rejects.toThrow(failure('unknown-format')),
  )

  it('rejects text that was cut off anywhere', async () => {
    const envelope = await toEnvelope(createDoc())
    const file = toFileText(envelope)
    const link = toLink(envelope, APP)
    for (let length = file.indexOf(',') + 1; length < file.length - 3; length += 13) {
      await expect(readImport(file.slice(0, length)), `file ${length}`).rejects.toThrow(
        failure('damaged'),
      )
    }
    for (let length = link.indexOf('&') + 20; length < link.length; length += 13) {
      await expect(readImport(link.slice(0, length)), `link ${length}`).rejects.toThrow(
        failure('damaged'),
      )
    }
  })

  /** A file with this update, and the ID of the list in `doc`. */
  async function withUpdate(update: Uint8Array, doc = createDoc()): Promise<string> {
    const envelope = await toEnvelope(doc)
    const encoded = toBase64Url(await deflate(new Uint8Array(update)))
    return toFileText({ ...envelope, update: encoded })
  }

  it('only fails in known ways on random damage', async () => {
    const doc = createDoc()
    const envelope = await toEnvelope(doc)
    const original = Y.encodeStateAsUpdate(doc)
    for (let i = 0; i < 300; i++) {
      const bytes = original.slice()
      bytes[(i * 7919) % bytes.length]! ^= 1 + ((i * 31) % 255)
      const update = toBase64Url(await deflate(new Uint8Array(bytes)))
      const result = readImport(toFileText({ ...envelope, update })).then(
        (incoming) => readProgress(incoming.doc) instanceof Map,
        (error: unknown) => error instanceof ImportError,
      )
      expect(await result).toBe(true)
    }
  })

  it.each<[string, Partial<Record<keyof Envelope, unknown>>, ImportProblem]>([
    ['a newer format', { formatVersion: 2, update: { new: true } }, 'needs-update'],
    ['a newer schema', { schemaVersion: SCHEMA_VERSION + 1 }, 'needs-update'],
    ['no version', { formatVersion: undefined }, 'damaged'],
    ['a malformed ID', { spaceId: '../../etc' }, 'damaged'],
    ['another ID', { spaceId: '00000000-0000-4000-8000-000000000000' }, 'damaged'],
    ['no update', { update: '' }, 'damaged'],
    ['an update of another type', { update: ['x'] }, 'damaged'],
    ['an update that is not base64url', { update: 'ä' }, 'damaged'],
    ['an update that is not compressed', { update: 'AAAA' }, 'damaged'],
  ])('rejects %s', async (_, changes, problem) => {
    const envelope = { ...(await toEnvelope(createDoc())), ...changes }
    await expect(readImport(JSON.stringify(envelope))).rejects.toThrow(failure(problem))
  })

  it('checks the document itself, whatever the envelope says', async () => {
    const doc = createDoc()
    const envelope = await toEnvelope(doc)
    spaceMaps(doc).meta.set('schemaVersion', SCHEMA_VERSION + 1)
    const { update } = await toEnvelope(doc)
    await expect(readImport(toFileText({ ...envelope, update }))).rejects.toThrow(
      failure('needs-update'),
    )
    await expect(readImport(await withUpdate(Y.encodeStateAsUpdate(new Y.Doc())))).rejects.toThrow(
      failure('damaged'),
    )
  })

  it('rejects an update that depends on missing data', async () => {
    const doc = createDoc()
    const full = Y.encodeStateAsUpdate(doc)
    const later = new Y.Doc()
    Y.applyUpdate(later, full)
    const entry = { done: true, date: '2026-12-31', by: '' }
    spaceMaps(later).progress.set('pack/missing', entry)
    const state = Y.encodeStateVector(later)
    spaceMaps(later).progress.set('pack/late', entry)
    const incomplete = Y.mergeUpdates([full, Y.encodeStateAsUpdate(later, state)])
    await expect(readImport(await withUpdate(full, doc))).resolves.toBeDefined()
    await expect(readImport(await withUpdate(incomplete, doc))).rejects.toThrow(failure('damaged'))
  })

  it('rejects oversized input', async () => {
    await expect(readImport('x'.repeat(MAX_TEXT_LENGTH + 1))).rejects.toThrow(failure('too-big'))
    const bomb = await withUpdate(new Uint8Array(MAX_UPDATE_BYTES + 1))
    expect(bomb.length).toBeLessThan(50_000)
    await expect(readImport(bomb)).rejects.toThrow(failure('too-big'))
  })
})
