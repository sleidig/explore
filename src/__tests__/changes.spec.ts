import { describe, expect, it, vi } from 'vitest'
import { canBeExplored, changesByDay } from '@/changes'
import type { Pack } from '@/packs/types'
import type { Note, ProgressEntry, SharedEntry } from '@/sync/space'

const pack = (id: string, names: string[]): Pack => ({
  id,
  version: 1,
  title: id,
  description: '',
  asOf: '2026-12',
  items: names.map((name) => ({ id: name.toLowerCase(), name })),
})
const packs = [pack('one', ['A', 'B', 'C', 'D']), pack('two', ['A', 'E'])]
const now = new Date(2026, 11, 31, 12)

const entry = (date: string, time?: string): ProgressEntry => ({
  done: true,
  date,
  ...(time && { time }),
  by: '',
})
const sorted = (entries: Record<string, SharedEntry>) =>
  changesByDay(packs, new Map(Object.entries(entries)), now).map(({ date, changes }) => [
    date,
    changes.map(({ key }) => key),
  ])

describe('changesByDay', () => {
  it('sorts by day and time, with entries without a time after the others of that day', () => {
    const entries = {
      'progress/one/a': entry('2026-12-30'),
      'progress/one/b': entry('2026-12-31'),
      'progress/one/c': entry('2026-12-31', '08:00:00'),
      'progress/one/d': entry('2026-12-30', '23:00:00'),
      'progress/two/a': entry('2026-12-31'),
      'progress/two/e': entry('2026-12-31', '08:00:01'),
    }
    expect(sorted(entries)).toEqual([
      ['2026-12-31', ['progress/two/e', 'progress/one/c', 'progress/two/a', 'progress/one/b']],
      ['2026-12-30', ['progress/one/d', 'progress/one/a']],
    ])
  })

  it('leaves out unknown places and packs', () => {
    const today = entry('2026-12-31')
    expect(
      sorted({ 'progress/one/x': today, 'progress/three/a': today, '': today, __proto__x: today }),
    ).toEqual([])
  })

  it('puts dates that cannot be right last, but allows for other time zones', () => {
    const entries = {
      'progress/one/a': entry('2099-01-01', '10:00:00'),
      'progress/one/b': entry('2026-02-31'),
      'progress/one/c': entry('9999-99-99'),
      'progress/one/d': entry('1970-01-01'),
      'progress/two/a': entry('2027-01-01', '01:00:00'),
      'progress/two/e': entry('2027-01-02'),
    }
    expect(sorted(entries)).toEqual([
      ['2027-01-01', ['progress/two/a']],
      ['1970-01-01', ['progress/one/d']],
      [null, ['progress/one/a', 'progress/one/b', 'progress/one/c', 'progress/two/e']],
    ])
  })

  it('shows a changed date once, at the time of the change', () => {
    const edited = { date: '2026-12-30', time: '09:00:00', by: 'Kim' }
    const entries = {
      'progress/one/a': { ...entry('2019-07-03'), edited },
      // By a wrong clock. Nothing is known about the change then.
      'progress/one/b': { ...entry('2019-07-03'), edited: { ...edited, date: '2040-01-01' } },
      'progress/one/c': { ...entry('2019-07-04'), edited: { ...edited, date: '2026-02-31' } },
    }
    const days = changesByDay(packs, new Map(Object.entries(entries)), now)
    expect(
      days.map(({ date, changes }) => [
        date,
        ...changes.map(({ key, what, by, newDate }) => [key, what, by, newDate]),
      ]),
    ).toEqual([
      ['2026-12-30', ['progress/one/a', 'redated', 'Kim', '2019-07-03']],
      ['2019-07-04', ['progress/one/c', 'explored', '', undefined]],
      ['2019-07-03', ['progress/one/b', 'explored', '', undefined]],
    ])
  })

  it('mixes ticks, notes and focus of packs with pages', () => {
    const paged: Pack = {
      ...pack('q', ['A']),
      topics: [{ id: 't', name: 'T' }],
      regions: [{ id: 'r', name: 'R', items: ['a'] }],
    }
    const note: Note = {
      ...{ pack: 'q', subject: 'r', topic: 't', text: 'Hi' },
      ...{ date: '2026-12-29', time: '10:00:00', by: 'Alex' },
    }
    const edited = { date: '2026-12-30', time: '09:00:00', by: 'Kim' }
    const entries: Record<string, SharedEntry> = {
      'progress/q/a': entry('2026-12-30', '08:00:00'),
      'focus/q/a': { on: true, date: '2026-12-30', time: '08:30:00', by: 'Kim' },
      'focus/q/r': { on: false, date: '2026-12-29', by: '' },
      'notes/new': note,
      'notes/edited': { ...note, edited },
      // An edit in the future, by a wrong clock.
      'notes/wrong': { ...note, edited: { ...edited, date: '2030-01-01' } },
      // Nothing that is shown anywhere.
      'progress/q/r': entry('2026-12-30'),
      'focus/one/a': { on: true, date: '2026-12-30', by: '' },
      'focus/q/x': { on: true, date: '2026-12-30', by: '' },
      'notes/unknown': { ...note, subject: 'x' },
      'notes/without-pages': { ...note, pack: 'one', subject: 'a' },
    }
    const days = changesByDay([...packs, paged], new Map(Object.entries(entries)), now)
    expect(
      days.map(({ date, changes }) => [
        date,
        ...changes.map(({ key, what, by }) => [key, what, by].join(' ')),
      ]),
    ).toEqual([
      ['2026-12-30', 'notes/edited edited Kim', 'focus/q/a started Kim', 'progress/q/a explored '],
      ['2026-12-29', 'notes/new added Alex', 'notes/wrong added Alex', 'focus/q/r ended '],
    ])
  })
})

it('knows which days someone can have explored something', () => {
  vi.useFakeTimers({ now })
  try {
    const possible = ['2026-12-31', '2019-07-03', '2024-02-29', '1900-01-01']
    const impossible = ['2027-01-01', '1899-12-31', '0019-07-03', '2023-02-29', '12026-01-01', '']
    expect(possible.filter(canBeExplored)).toEqual(possible)
    expect(impossible.filter(canBeExplored)).toEqual([])
  } finally {
    vi.useRealTimers()
  }
})
