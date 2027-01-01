import { describe, expect, it } from 'vitest'
import { changesByDay } from '@/changes'
import type { Pack } from '@/packs/types'
import type { ProgressEntry } from '@/sync/space'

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
const sorted = (entries: Record<string, ProgressEntry>) =>
  changesByDay(packs, new Map(Object.entries(entries)), now).map(({ date, changes }) => [
    date,
    changes.map(({ key }) => key),
  ])

describe('changesByDay', () => {
  it('sorts by day and time, with entries without a time after the others of that day', () => {
    const entries = {
      'one/a': entry('2026-12-30'),
      'one/b': entry('2026-12-31'),
      'one/c': entry('2026-12-31', '08:00:00'),
      'one/d': entry('2026-12-30', '23:00:00'),
      'two/a': entry('2026-12-31'),
      'two/e': entry('2026-12-31', '08:00:01'),
    }
    expect(sorted(entries)).toEqual([
      ['2026-12-31', ['two/e', 'one/c', 'two/a', 'one/b']],
      ['2026-12-30', ['one/d', 'one/a']],
    ])
  })

  it('leaves out unknown places and packs', () => {
    const today = entry('2026-12-31')
    expect(sorted({ 'one/x': today, 'three/a': today, '': today, __proto__x: today })).toEqual([])
  })

  it('puts dates that cannot be right last, but allows for other time zones', () => {
    const entries = {
      'one/a': entry('2099-01-01', '10:00:00'),
      'one/b': entry('2026-02-31'),
      'one/c': entry('9999-99-99'),
      'one/d': entry('1970-01-01'),
      'two/a': entry('2027-01-01', '01:00:00'),
      'two/e': entry('2027-01-02'),
    }
    expect(sorted(entries)).toEqual([
      ['2027-01-01', ['two/a']],
      ['1970-01-01', ['one/d']],
      [null, ['one/a', 'one/b', 'one/c', 'two/e']],
    ])
  })
})
