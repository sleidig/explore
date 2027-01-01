import { describe, expect, it } from 'vitest'
import type { ListFilter } from '../filter'
import { hasOutline, outline, partsAround } from '../outline'
import { findSubject, placeOf, regionOf } from '../subject'
import type { Pack } from '../types'

const pack: Pack = {
  id: 'test',
  version: 1,
  title: 'Test',
  description: '',
  asOf: '2027-01',
  items: [
    { id: 'a', name: 'Åland' },
    { id: 'b', name: 'Belize' },
    { id: 'c', name: 'Chad' },
    { id: 'd', name: 'Denmark' },
    { id: 'e', name: 'Eldorado' },
    { id: 'z', name: 'Zaire', retired: true },
  ],
  groups: [
    { id: 'old', name: 'Old World', items: ['c', 'b', 'a', 'z', 'e'] },
    { id: 'new', name: 'New World', items: ['d'] },
  ],
  regions: [
    { id: 'north', name: 'North Side', items: ['a', 'b'] },
    { id: 'south', name: 'South Side', items: ['c', 'z'] },
    { id: 'west', name: 'West', items: ['d'] },
  ],
}

/** One text per group, with `*` for sections that are found as a whole. */
function show(filter: Partial<ListFilter> = {}, explored: string[] = []) {
  const all = { groupId: null, query: '', hideExplored: false, alphabetical: false, ...filter }
  return outline(pack, all, ({ id }) => explored.includes(id)).map(
    ({ group, only, sections }) =>
      `${group.id}${only ? `=${only.id}` : ''} ${sections
        .map(
          ({ region, items, isFound }) =>
            `${region?.id ?? '-'}:${items.map(({ id }) => id).join('')}${isFound ? '*' : ''}`,
        )
        .join(' ')}`,
  )
}

describe('outline', () => {
  it('has groups, in them regions, and in them items in the order of the group', () => {
    expect(show()).toEqual(['old north:ba* south:c* -:e*', 'new=west west:d*'])
    expect(show({ groupId: 'new' })).toHaveLength(2)
  })

  it('leaves out what is explored, and then empty regions and groups', () => {
    expect(show({}, ['c', 'd', 'z'])).toEqual(['old north:ba* south:cz* -:e*', 'new=west west:d*'])
    expect(show({ hideExplored: true }, ['c', 'd', 'z'])).toEqual(['old north:ba* -:e*'])
    expect(show({ hideExplored: true }, ['a', 'b', 'c', 'd', 'e'])).toEqual([])
  })

  it('finds items, and everything in regions and groups', () => {
    expect(show({ query: 'aland' })).toEqual(['old north:a'])
    expect(show({ query: 'nörth' })).toEqual(['old north:ba*'])
    expect(show({ query: 'side' })).toEqual(['old north:ba* south:c*'])
    expect(show({ query: 'side', hideExplored: true }, ['a', 'c'])).toEqual(['old north:b*'])
    expect(show({ query: 'new' })).toEqual(['new=west west:d*'])
    expect(show({ query: 'world' })).toEqual(show())
    expect(show({ query: 'nothing' })).toEqual([])
  })

  it('is only for packs with regions', () => {
    expect(hasOutline(pack)).toBe(true)
    expect(hasOutline({ ...pack, regions: undefined })).toBe(false)
  })
})

it('knows what has to be unfolded for an item or region', () => {
  expect(partsAround(pack, 'b')).toEqual(['group/old', 'region/north'])
  expect(partsAround(pack, 'south')).toEqual(['group/old', 'region/south'])
  expect(partsAround(pack, 'e')).toEqual(['group/old'])
  expect(partsAround(pack, 'x')).toEqual([])
})

it('looks up regions like items', () => {
  expect(findSubject(pack, 'north')?.name).toBe('North Side')
  expect(findSubject(pack, 'a')?.name).toBe('Åland')
  expect(findSubject(pack, 'x')).toBeUndefined()
  expect(regionOf(pack, 'c')?.id).toBe('south')
  expect(regionOf(pack, 'e')).toBeUndefined()
})

it('leads to pages of items, and to regions in the list', () => {
  expect(placeOf('p', pack.items[0]!)).toEqual({
    name: 'about',
    params: { packId: 'p', subject: 'a' },
  })
  expect(placeOf('p', pack.regions![0]!)).toEqual({
    name: 'list',
    params: { packId: 'p' },
    query: { region: 'north' },
  })
})
