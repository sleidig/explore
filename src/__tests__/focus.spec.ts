import { expect, it } from 'vitest'
import { countLinks, firstLinks, focusGroups, type FocusGroup } from '@/focus'
import type { Pack } from '@/packs/types'
import type { FocusEntry } from '@/sync/space'

const items = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, name: id }))
const regions = [
  { id: 'r1', name: 'R1', items: ['a', 'b'] },
  { id: 'r2', name: 'R2', items: ['c', 'd'] },
]
const pack: Pack = {
  ...{ id: 'p', version: 1, title: 'P', description: '', asOf: '2027-01' },
  ...{ items, regions },
}

const on = (date: string, time?: string): FocusEntry => ({ on: true, date, time, by: '' })
const groups = (focus: Record<string, FocusEntry>) =>
  focusGroups(pack, new Map(Object.entries(focus)))
const ids = (all: FocusGroup[]) =>
  all.map(({ region, items }) => [region?.id ?? '', ...items.map(({ id }) => id)].join(' '))

it('shows regions with their items, then other items, latest first', () => {
  const all = groups({
    'p/a': on('2027-01-01'),
    'p/c': on('2027-01-02'),
    'p/d': on('2027-01-02', '12:00:00'),
    'p/e': on('2027-01-03'),
    'p/r1': { ...on('2027-01-04'), on: false },
    'p/r2': on('2026-12-01'),
    'p/unknown': on('2027-01-01'),
    'other/b': on('2027-01-01'),
  })
  expect(ids(all)).toEqual(['r2 d c', ' e a'])
  expect(countLinks(all)).toBe(5)
  expect(ids(firstLinks(all, 5))).toEqual(['r2 d c', ' e a'])
  expect(ids(firstLinks(all, 4))).toEqual(['r2 d c', ' e'])
  expect(ids(firstLinks(all, 3))).toEqual(['r2 d c'])
  expect(ids(firstLinks(all, 1))).toEqual(['r2'])
})

it('has nothing to show without focus', () => {
  expect(groups({})).toEqual([])
  expect(groups({ 'p/r1': { ...on('2027-01-04'), on: false } })).toEqual([])
})
