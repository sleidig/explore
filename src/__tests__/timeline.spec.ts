import { describe, expect, it } from 'vitest'
import type { Pack } from '@/packs/types'
import type { Note, ProgressEntry, SharedEntry } from '@/sync/space'
import { startOf, summaryOf, timelineOf } from '@/timeline'

const plain: Pack = {
  id: 'plain',
  version: 1,
  title: 'Plain',
  description: '',
  asOf: '2026-12',
  groups: [
    { id: 'g1', name: 'G1', items: ['a', 'b'] },
    { id: 'g2', name: 'G2', items: ['b'] },
  ],
  items: ['A', 'B', 'C', 'D'].map((name) => ({ id: name.toLowerCase(), name })),
}
const paged: Pack = {
  ...plain,
  id: 'paged',
  topics: [{ id: 't', name: 'T' }],
  regions: [{ id: 'r', name: 'R', items: ['a'] }],
}
const now = new Date(2026, 11, 31, 12)

const tick = (date: string, time?: string, by = ''): ProgressEntry => ({
  done: true,
  date,
  ...(time && { time }),
  by,
})
const note = (subject: string, date: string, time?: string, by = ''): Note => ({
  ...{ pack: 'paged', subject, topic: 't', text: 'Hi' },
  ...{ date, ...(time && { time }), by },
})
const timeline = (entries: Record<string, SharedEntry>) =>
  timelineOf([plain, paged], new Map(Object.entries(entries)), now)
const daysOf = (entries: Record<string, SharedEntry>) =>
  timeline(entries).flatMap(({ days }) => days)
/** "paged/a ✓ n1 n2": the place, whether it was explored on that day, and its notes. */
const placesOf = (entries: Record<string, SharedEntry>) =>
  daysOf(entries).map(({ date, stories, ticked }) => [
    date,
    ...[...stories, ...ticked].map(({ key, isExplored, notes }) =>
      [key, ...(isExplored ? ['✓'] : []), ...notes.map(([id]) => id.slice(6))].join(' '),
    ),
  ])

describe('timelineOf', () => {
  it('groups by month and day, newest first, and counts', () => {
    const months = timeline({
      'progress/plain/a': tick('2026-10-31'),
      'progress/plain/b': tick('2026-12-01'),
      'progress/plain/c': tick('2026-12-24'),
      'progress/plain/d': tick('2026-12-24'),
      'notes/n': note('r', '2025-12-24'),
    })
    expect(months.map((month) => [month.month, summaryOf(month)])).toEqual([
      ['2026-12', '3 explored'],
      ['2026-10', '1 explored'],
      ['2025-12', '1 note'],
    ])
    expect(months[0]!.days.map(({ date }) => date)).toEqual(['2026-12-24', '2026-12-01'])
    expect(summaryOf({ month: null, explored: 12, notes: 3, days: [] })).toBe(
      '12 explored · 3 notes',
    )
  })

  it('shows a place once per day, with what was written about it', () => {
    const entries = {
      'progress/paged/a': tick('2026-12-24', '10:00:00'),
      'notes/n1': note('a', '2026-12-24', '11:00:00'),
      'notes/n2': note('a', '2026-12-24', '12:00:00'),
      'notes/n3': note('a', '2026-12-25'),
      // The same ID in another pack is another place.
      'progress/plain/a': tick('2026-12-24'),
    }
    expect(placesOf(entries)).toEqual([
      ['2026-12-25', 'paged/a n3'],
      ['2026-12-24', 'paged/a ✓ n2 n1', 'plain/a ✓'],
    ])
  })

  it('keeps edited notes on the day they were written', () => {
    const edited = { date: '2026-12-30', time: '10:00:00', by: 'Kim' }
    const entries = {
      'notes/n1': { ...note('a', '2026-11-02', undefined, 'Alex'), edited },
      'notes/n2': { ...note('r', '2026-11-01'), edited: { ...edited, date: '2040-01-01' } },
    }
    expect(placesOf(entries)).toEqual([
      ['2026-11-02', 'paged/a n1'],
      ['2026-11-01', 'paged/r n2'],
    ])
    expect(daysOf(entries)[0]!.by).toBe('by Alex')
  })

  it('moves places to the day on which they were explored, not that of the change', () => {
    const edited = { date: '2026-12-30', time: '10:00:00', by: 'Kim' }
    const entries = {
      'progress/plain/a': { ...tick('2019-07-03', undefined, 'Alex'), edited },
      'progress/plain/b': { ...tick('2018-01-01'), edited: { ...edited, date: '2040-01-01' } },
    }
    expect(placesOf(entries)).toEqual([
      ['2019-07-03', 'plain/a ✓'],
      ['2018-01-01', 'plain/b ✓'],
    ])
    expect(daysOf(entries)[0]!.by).toBe('by Alex')
  })

  it('leaves out what was unticked, in focus, or is unknown', () => {
    const today = '2026-12-31'
    expect(
      timeline({
        'progress/plain/a': { ...tick(today), done: false },
        'focus/paged/a': { on: true, date: today, by: '' },
        'progress/plain/x': tick(today),
        'progress/other/a': tick(today),
        'progress/paged/r': tick(today),
        'notes/subject': note('x', today),
        'notes/pack': { ...note('a', today), pack: 'other' },
        'notes/without-pages': { ...note('a', today), pack: 'plain' },
      }),
    ).toEqual([])
  })

  it('puts dates that cannot be right last', () => {
    const entries = {
      'progress/plain/a': tick('2040-01-01'),
      'progress/plain/b': tick('2026-02-31'),
      'progress/plain/c': tick('2026-02-28'),
      // It can be tomorrow already in other time zones.
      'progress/plain/d': tick('2027-01-01'),
    }
    expect(placesOf(entries)).toEqual([
      ['2027-01-01', 'plain/d ✓'],
      ['2026-02-28', 'plain/c ✓'],
      [null, 'plain/a ✓', 'plain/b ✓'],
    ])
    expect(timeline(entries).map(({ month }) => month)).toEqual(['2027-01', '2026-02', null])
  })

  it('sorts a day by time, then by name, whatever order the entries have', () => {
    const day = '2026-12-24'
    const entries = Object.entries({
      'progress/plain/a': tick(day),
      'progress/plain/b': tick(day, '08:00:00'),
      'progress/plain/c': tick(day, '09:00:00'),
      'progress/plain/d': tick(day),
      'progress/paged/a': tick(day),
    })
    const expected = [[day, 'plain/c ✓', 'plain/b ✓', 'paged/a ✓', 'plain/a ✓', 'plain/d ✓']]
    expect(placesOf(Object.fromEntries(entries))).toEqual(expected)
    expect(placesOf(Object.fromEntries(entries.reverse()))).toEqual(expected)
  })

  it('names people as rarely as possible', () => {
    const day = '2026-12-24'
    const names = (...entries: SharedEntry[]) => {
      const keys = ['progress/plain/a', 'progress/plain/b', 'progress/plain/c']
      const all = entries.map((entry, i) => ['text' in entry ? `notes/${i}` : keys[i], entry])
      const { by, hasAuthors } = daysOf(Object.fromEntries(all))[0]!
      return [by, hasAuthors]
    }
    const [alex, kim, nobody] = ['Alex', 'Kim', ''].map((by) => tick(day, undefined, by))
    const [alexWrote, kimWrote] = ['Alex', 'Kim'].map((by) => note('a', day, undefined, by))
    expect(names(nobody!, nobody!)).toEqual(['', false])
    expect(names(alex!, alex!, alexWrote!)).toEqual(['by Alex', false])
    expect(names(alex!, kimWrote!)).toEqual(['explored by Alex', true])
    expect(names(alex!, kim!)).toEqual(['explored by Alex and Kim', true])
    expect(names(alex!, nobody!)).toEqual(['explored by Alex and others', true])
    expect(names(nobody!, kimWrote!)).toEqual(['', true])
    expect(names(alexWrote!, kimWrote!)).toEqual(['', true])
  })

  it('knows the groups of items, and of regions by their items', () => {
    const [day] = daysOf({
      'progress/plain/b': tick('2026-12-24'),
      'progress/plain/c': tick('2026-12-24'),
      'notes/n': note('r', '2026-12-24'),
    })
    const groups = [...day!.stories, ...day!.ticked].map((place) =>
      place.groups.map(({ id }) => id),
    )
    expect(groups).toEqual([['g1'], ['g1', 'g2'], []])
  })
})

describe('startOf', () => {
  const months = timeline({
    'progress/plain/a': tick('2026-12-24'),
    'progress/plain/b': tick('2026-12-12'),
    'progress/plain/c': tick('2040-01-01'),
  })

  it('is the day on which the list was created', () => {
    expect(startOf('2026-12-12', months)).toBe('2026-12-12')
    expect(startOf('2026-12-01', months)).toBe('2026-12-01')
  })

  it('is unknown if that cannot be true', () => {
    expect(startOf('2026-12-13', months)).toBeUndefined()
    expect(startOf('2026-02-31', months)).toBeUndefined()
    expect(startOf(undefined, months)).toBeUndefined()
    expect(startOf('2026-12-12', [])).toBeUndefined()
    const unclear = timeline({ 'progress/plain/c': tick('2040-01-01') })
    expect(startOf('2026-12-12', unclear)).toBeUndefined()
  })
})
