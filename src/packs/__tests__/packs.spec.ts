// @vitest-environment node
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { positions, type Feature, type Position } from '../../../packs/scripts/rules'
import { checkPackFile } from '../../../packs/scripts/shared'
import { packs } from '..'
import type { Pack } from '../types'
import published from './published-ids.json'

const publishedIds: Record<string, string[]> = published

describe('list packs', () => {
  it('still contain every published pack', () => {
    expect(packs.map((pack) => pack.id)).toEqual(expect.arrayContaining(Object.keys(publishedIds)))
  })

  // The rules are in packs/scripts/rules.ts: `npm run packs:check` checks the same and says what to do.
  it.each(packs)('$id follows the rules', ({ id }) => {
    const { errors, unpublished } = checkPackFile(id)
    expect(errors).toEqual([])
    expect(unpublished, 'new IDs: run `npm run packs:publish-ids`').toEqual([])
  })
})

function readGeometry(pack: Pack): Feature[] {
  return JSON.parse(readFileSync(`packs/${pack.geometry}`, 'utf8')).features
}

const berlin = { west: 13.08, south: 52.33, east: 13.77, north: 52.68 }
const germany = { west: 5.8, south: 47.2, east: 15.1, north: 55.1 }
const bounds: Record<string, typeof berlin> = {
  'berlin-ubahn': berlin,
  'berlin-sbahn': berlin,
  'german-states': germany,
  'german-districts': germany,
}

// What is special about these packs. What follows from the format is checked above.
const networks = packs.filter((pack) => ['berlin-ubahn', 'berlin-sbahn'].includes(pack.id))

describe('pack geometry', () => {
  it.each(packs.filter(({ id }) => id in bounds))('$id lies where it should', (pack) => {
    const { west, south, east, north } = bounds[pack.id]!
    const all: Position[] = pack.items.flatMap(({ coords }) => (coords ? [coords] : []))
    for (const feature of readGeometry(pack)) all.push(...positions(feature))
    expect(
      all.filter(([lon, lat]) => !(lon >= west && lon <= east && lat >= south && lat <= north)),
    ).toEqual([])
  })

  it.each(networks)('$id has QIDs, a city and lines through all stations', (pack) => {
    const coords = new Map(pack.items.map((item) => [item.id, item.coords]))
    expect(pack.items.filter((item) => !item.coords || !item.wikidata)).toEqual([])

    const features = readGeometry(pack)
    const lines = features.filter(({ properties }) => properties.kind === 'line')
    expect(lines.map(({ properties }) => properties.id)).toEqual(pack.groups!.map(({ id }) => id))
    for (const [index, { items }] of pack.groups!.entries()) {
      const line = positions(lines[index]!)
      expect(line.slice(0, items.length)).toEqual(items.map((id) => coords.get(id)))
    }
    expect(features.filter(({ properties }) => properties.kind === 'background')).toHaveLength(1)
  })

  it('closes the ring', () => {
    const pack = packs.find(({ id }) => id === 'berlin-sbahn')!
    const ring = positions(readGeometry(pack).find(({ properties }) => properties.id === 's41-42')!)
    expect(ring.at(-1)).toEqual(ring[0])
  })

  it('credits German boundaries as their licence demands', () => {
    const credits = packs.filter(({ id }) => id.startsWith('german-')).map((p) => p.attribution)
    expect(credits).toHaveLength(2)
    for (const credit of credits) expect(credit).toMatch(/^© BKG \(\d{4}\) dl-de\/by-2-0/)
  })
})

it('has the 22 regions of the UN, each with all its countries on one continent', () => {
  const { groups, regions, items } = packs.find(({ id }) => id === 'countries')!
  expect(regions).toHaveLength(22)
  expect(regions!.flatMap((region) => region.items).sort()).toEqual(
    items.map((item) => item.id).sort(),
  )
  const continents = regions!.map((region) =>
    groups!.filter((group) => region.items.every((id) => group.items.includes(id))),
  )
  expect(continents.filter((found) => found.length !== 1)).toEqual([])
})

it('has every country on one continent, and every district in one state', () => {
  for (const id of ['countries', 'german-districts']) {
    const pack = packs.find((candidate) => candidate.id === id)!
    expect(pack.groups!.flatMap(({ items }) => items).sort()).toEqual(
      pack.items.map((item) => item.id).sort(),
    )
  }
})
