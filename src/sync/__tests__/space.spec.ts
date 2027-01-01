import { expect, it } from 'vitest'
import * as Y from 'yjs'
import {
  cleanLines,
  initSpace,
  MAX_NOTE,
  readCreated,
  readFocus,
  readNotes,
  readProgress,
  spaceMaps,
} from '../space'

it('reads when a list was created, and ignores anything that is no date', () => {
  const doc = new Y.Doc()
  expect(readCreated(doc)).toBeUndefined()
  initSpace(doc, 'List', [], '2026-12-12')
  expect(readCreated(doc)).toBe('2026-12-12')
  const meta = doc.getMap<unknown>('meta')
  for (const created of ['yesterday', '2026-12-12T10:00', 20261212, null, {}, new Y.Map()]) {
    meta.set('created', created)
    expect(readCreated(doc)).toBeUndefined()
  }
})

it('reads a valid time and ignores anything else, without losing the entry', () => {
  const doc = new Y.Doc()
  const entry = { done: true, date: '2026-12-31', by: '' }
  const progress = doc.getMap<unknown>('progress')
  progress.set('none', entry)
  progress.set('valid', { ...entry, time: '23:59:59' })
  const malformed = ['24:00:00', '12:60:00', '1:2:3', '12:00', '12:00:00Z', '', 120000, null, {}]
  malformed.forEach((time, i) => progress.set(`malformed-${i}`, { ...entry, time }))

  const entries = readProgress(doc)
  expect(entries.get('none')).toStrictEqual(entry)
  expect(entries.get('valid')).toStrictEqual({ ...entry, time: '23:59:59' })
  malformed.forEach((_, i) => expect(entries.get(`malformed-${i}`)).toStrictEqual(entry))
})

const note = {
  pack: 'p',
  subject: 's',
  topic: 'cuisine',
  text: 'Soup',
  date: '2027-01-01',
  time: '12:00:00',
  by: 'Alex',
}

it('reads notes, and skips or repairs malformed ones', () => {
  const doc = new Y.Doc()
  const notes = doc.getMap<unknown>('notes')
  const edited = { date: '2027-01-02', by: 'Kim' }
  notes.set('plain', note)
  notes.set('edited', { ...note, edited, mood: 'great' })
  const unusable = {
    text: 'Soup',
    null: null,
    map: new Y.Map(Object.entries(note)),
    noPack: { ...note, pack: 1 },
    noSubject: { ...note, subject: undefined },
    noTopic: { ...note, topic: ' \n' },
    noText: { ...note, text: ['Soup'] },
    blank: { ...note, text: ' \n\u202e ' },
    date: { ...note, date: '1 Jan' },
  }
  for (const [id, value] of Object.entries(unusable)) notes.set(id, value)
  notes.set('time', { ...note, time: '25:00:00' })
  notes.set('by', { ...note, by: {} })
  notes.set('edit1', { ...note, edited: 'yesterday' })
  notes.set('edit3', { ...note, edited: { ...edited, time: '12:00:00' } })
  notes.set('edit4', { ...note, edited: { ...edited, time: 'noon' } })
  notes.set('edit2', { ...note, edited: { date: '2027-01-02', by: 3 } })

  const withoutTime = { ...note, time: undefined }
  delete withoutTime.time
  expect(Object.fromEntries(readNotes(doc))).toStrictEqual({
    plain: note,
    edited: { ...note, edited },
    time: withoutTime,
    by: { ...note, by: '' },
    edit1: note,
    edit2: { ...note, edited: { date: '2027-01-02', by: '' } },
    edit3: { ...note, edited: { ...edited, time: '12:00:00' } },
    edit4: { ...note, edited },
  })
})

it('reads who changed the date of a tick, and ignores malformed edits without losing the tick', () => {
  const doc = new Y.Doc()
  const progress = doc.getMap<unknown>('progress')
  const entry = { done: true, date: '2019-07-03', by: 'Alex' }
  const edited = { date: '2027-01-02', time: '10:00:00', by: 'Kim' }
  progress.set('edited', { ...entry, edited: { ...edited, mood: 'great' } })
  progress.set('repaired', { ...entry, edited: { ...edited, time: 'noon', by: 3 } })
  // It belongs to the tick, and ends with it.
  progress.set('unticked', { ...entry, done: false, edited })
  const malformed = ['yesterday', null, 7, [], {}, { ...edited, date: 'now' }]
  malformed.forEach((value, i) => progress.set(`malformed-${i}`, { ...entry, edited: value }))

  const entries = readProgress(doc)
  expect(entries.get('edited')).toStrictEqual({ ...entry, edited })
  expect(entries.get('repaired')).toStrictEqual({
    ...entry,
    edited: { date: '2027-01-02', by: '' },
  })
  expect(entries.get('unticked')).toStrictEqual({ ...entry, done: false })
  malformed.forEach((_, i) => expect(entries.get(`malformed-${i}`)).toStrictEqual(entry))
})

it('reads what is in focus, and skips or repairs malformed entries', () => {
  const doc = new Y.Doc()
  const focus = doc.getMap<unknown>('focus')
  const entry = { on: true, date: '2027-01-01', time: '12:00:00', by: 'Alex' }
  focus.set('p/a', { ...entry, mood: 'great' })
  focus.set('p/b', { ...entry, on: false, time: '12', by: null })
  const unusable = ['on', null, 7, {}, { ...entry, on: 1 }, { ...entry, date: 'now' }, new Y.Map()]
  unusable.forEach((value, index) => focus.set(`p/${index}`, value))
  expect(Object.fromEntries(readFocus(doc))).toEqual({
    'p/a': entry,
    'p/b': { on: false, date: '2027-01-01', by: '' },
  })
})

it('cleans and shortens texts, but keeps their lines', () => {
  expect(cleanLines(' a\r\nb\rc\u2028d\n\n\te ', 100)).toBe('a\nb\nc\nd\n\n\te')
  expect(cleanLines('a\u0000\u0007\u202eb\u2066', 100)).toBe('ab')
  expect(cleanLines('🚇'.repeat(MAX_NOTE + 5), MAX_NOTE)).toBe('🚇'.repeat(MAX_NOTE))
  expect(cleanLines(42, 100)).toBe('')
})

it('keeps both notes of two people who write at the same time', () => {
  const [alice, bob] = [new Y.Doc(), new Y.Doc()]
  initSpace(alice, 'Ours', [], '2027-01-01')
  spaceMaps(alice).notes.set('shared', note)
  Y.applyUpdate(bob, Y.encodeStateAsUpdate(alice))

  spaceMaps(alice).notes.set('a', { ...note, by: 'Alice' })
  spaceMaps(bob).notes.set('b', { ...note, by: 'Bob' })
  // Editing wins over deleting, whoever was first.
  spaceMaps(alice).notes.delete('shared')
  spaceMaps(bob).notes.set('shared', { ...note, text: 'More soup' })
  Y.applyUpdate(alice, Y.encodeStateAsUpdate(bob))
  Y.applyUpdate(bob, Y.encodeStateAsUpdate(alice))

  expect([...readNotes(alice).keys()].sort()).toEqual(['a', 'b', 'shared'])
  expect(readNotes(alice).get('shared')?.text).toBe('More soup')
  expect(spaceMaps(alice).notes.toJSON()).toEqual(spaceMaps(bob).notes.toJSON())
})

it('gets notes and focus back from an app version that does not know them', () => {
  const current = new Y.Doc()
  initSpace(current, 'Ours', [], '2027-01-01')
  spaceMaps(current).notes.set('a', note)
  const inFocus = { on: true, date: '2027-01-01', by: 'Alex' }
  spaceMaps(current).focus.set('p/s', inFocus)

  // All that older versions do: these three maps, and passing on the whole document or changes.
  const old = new Y.Doc()
  for (const name of ['meta', 'packs', 'progress']) old.getMap(name)
  Y.applyUpdate(old, Y.encodeStateAsUpdate(current))
  old.getMap('progress').set('p/s', { done: true, date: '2027-01-02', by: 'Bob' })
  const reopened = new Y.Doc()
  reopened.getMap('progress')
  Y.applyUpdate(reopened, Y.encodeStateAsUpdate(old))

  const received = new Y.Doc()
  Y.applyUpdate(received, Y.encodeStateAsUpdate(reopened))
  expect(readNotes(received).get('a')).toEqual(note)
  expect(readFocus(received).get('p/s')).toEqual(inFocus)
  expect(readProgress(received).size).toBe(1)
  Y.applyUpdate(current, Y.encodeStateAsUpdate(reopened, Y.encodeStateVector(current)))
  expect(readNotes(current).get('a')).toEqual(note)
})
