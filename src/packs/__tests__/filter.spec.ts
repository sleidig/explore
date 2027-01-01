import { describe, expect, it } from 'vitest'
import { filterItems, groupItems, groupsByItem, normalise, type ListFilter } from '../filter'
import { wikiLinks } from '../subject'
import type { Pack } from '../types'

describe('normalise', () => {
  it.each([
    ['schonhauser', 'Schönhauser Allee'],
    ['strasse', 'Warschauer Straße'],
    ['STRASSE', 'Straße'],
    ['straße', 'Hauptstrasse'],
    ['messe nord icc', 'Messe Nord/ICC'],
    ['cote d’ivoire', "Côte d'Ivoire"],
    [' åland ', 'Aland Islands'],
  ])('finds %j in %j', (query, name) => {
    expect(normalise(name)).toContain(normalise(query))
  })
})

const pack: Pack = {
  id: 'test',
  version: 1,
  title: 'Test',
  description: '',
  asOf: '2026-12',
  items: [
    { id: 'c', name: 'Chad' },
    { id: 'a', name: 'Åland' },
    { id: 'z', name: 'Zaire', retired: true },
    { id: 'b', name: 'Belize' },
  ],
  groups: [
    { id: 'g1', name: 'G1', items: ['b', 'z', 'c'] },
    { id: 'g2', name: 'G2', items: ['c'] },
  ],
}

function ids(filter: Partial<ListFilter>, explored: string[] = []) {
  const all = { groupId: null, query: '', hideExplored: false, alphabetical: false, ...filter }
  return filterItems(pack, all, (item) => explored.includes(item.id)).map((item) => item.id)
}

describe('filterItems', () => {
  it('keeps the pack order by default', () => expect(ids({})).toEqual(['c', 'a', 'b']))

  it('sorts by name without changing the pack', () => {
    expect(ids({ alphabetical: true })).toEqual(['a', 'b', 'c'])
    expect(ids({})).toEqual(['c', 'a', 'b'])
  })

  it('shows a group in its own order', () => {
    expect(ids({ groupId: 'g1' })).toEqual(['b', 'c'])
    expect(ids({ groupId: 'g1', query: 'ch' })).toEqual(['c'])
  })

  it('shows retired items only if explored', () => {
    expect(ids({}, ['z'])).toEqual(['c', 'a', 'z', 'b'])
  })

  it('hides explored items', () => {
    expect(ids({ hideExplored: true }, ['c', 'z'])).toEqual(['a', 'b'])
  })
})

it('looks up items by group and groups by item', () => {
  expect(groupItems(pack, pack.groups![0]!).map((item) => item.name)).toEqual([
    'Belize',
    'Zaire',
    'Chad',
  ])
  expect(
    groupsByItem(pack)
      .get('c')
      ?.map((group) => group.id),
  ).toEqual(['g1', 'g2'])
  expect(groupsByItem({ ...pack, groups: undefined }).size).toBe(0)
})

it('links to wikis only where there is a page', () => {
  const names = (subject: Parameters<typeof wikiLinks>[0]) =>
    wikiLinks(subject).map(({ name, url }) => `${name} ${url.split('/').slice(-2).join('/')}`)
  expect(names({ id: 'Q1', name: '' })).toEqual([
    'Wikipedia enwiki/Q1',
    'Wikivoyage enwikivoyage/Q1',
  ])
  expect(names({ id: 'Q1', name: '', wikidata: 'Q2', noWikivoyage: true })).toEqual([
    'Wikipedia enwiki/Q2',
  ])
  expect(names({ id: 'slug', name: '' })).toEqual([])
})
