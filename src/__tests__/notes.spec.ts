import { expect, it } from 'vitest'
import { notesByTopic, topicKey, type NoteEntry } from '../notes'
import { noteText } from '../statusText'

const topics = [
  { id: 'cuisine', name: 'Cuisine' },
  { id: 'history-politics', name: 'History & politics', hint: 'Also current' },
]
const note = (id: string, topic: string, date = '2027-01-01', time?: string): NoteEntry => [
  id,
  { pack: 'p', subject: 's', topic, text: id, date, by: '', ...(time && { time }) },
]

it('finds the same topic in all ways to write it', () => {
  const key = (topic: string) => topicKey(topics, topic)
  expect(key('history-politics')).toBe('pack/history-politics')
  expect(key('HISTORY & Politics')).toBe('pack/history-politics')
  expect(key('Cuisiné ')).toBe('pack/cuisine')
  expect(key('Música')).toBe(key('musica'))
  expect(key('Music')).not.toBe(key('Música'))
  expect(key('🎵')).not.toBe(key('🍜'))
})

it('groups notes by topic, newest first, with own topics at the end', () => {
  const result = notesByTopic(topics, [
    note('a', 'cuisine', '2027-01-01', '10:00:00'),
    note('b', 'CUISINE', '2027-01-02'),
    note('c', 'cuisine', '2027-01-01', '11:00:00'),
    note('d', 'trains', '2027-01-05'),
    note('e', 'Trains', '2027-01-04'),
    note('f', 'Birds'),
  ])
  expect(result.map(({ name, notes }) => [name, notes.map(([id]) => id).join('')])).toEqual([
    ['Cuisine', 'bca'],
    ['History & politics', ''],
    ['Birds', 'f'],
    // Written as in the oldest note.
    ['Trains', 'de'],
  ])
  expect(result[1]).toMatchObject({ topic: 'history-politics', hint: 'Also current' })
})

it('shows a topic that the pack no longer has like an own one', () => {
  const result = notesByTopic([], [note('a', 'cuisine')])
  expect(result).toMatchObject([{ name: 'cuisine', topic: 'cuisine' }])
})

it('keeps topics that are being written about', () => {
  expect(notesByTopic(topics, [], ['cuisine', 'Trains']).map(({ name }) => name)).toEqual([
    'Cuisine',
    'History & politics',
    'Trains',
  ])
})

it('tells who edited a note only if that says something new', () => {
  const written = { ...note('a', 't')[1], by: 'Alex' }
  const text = (edited?: { date: string; by: string }) =>
    noteText({ ...written, ...(edited && { edited }) })
  expect(text()).toBe('1 Jan 2027 by Alex')
  expect(text({ date: '2027-01-01', by: 'Alex' })).toBe('1 Jan 2027 by Alex')
  expect(text({ date: '2027-01-02', by: 'Alex' })).toBe('1 Jan 2027 by Alex · edited 2 Jan 2027')
  expect(text({ date: '2027-01-01', by: 'Kim' })).toBe('1 Jan 2027 by Alex · edited by Kim')
})
