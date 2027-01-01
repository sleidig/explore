import { expect, it } from 'vitest'
import * as Y from 'yjs'
import { readProgress } from '../space'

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
