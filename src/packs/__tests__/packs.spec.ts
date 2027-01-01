import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { packs } from '..'
import type { Pack } from '../types'
import published from './published-ids.json'

const publishedIds: Record<string, string[]> = published

describe('list packs', () => {
  it('still contain every published pack', () => {
    expect(packs.map((pack) => pack.id)).toEqual(expect.arrayContaining(Object.keys(publishedIds)))
  })

  it.each(packs)('$id is consistent', (pack) => {
    const ids = pack.items.map((item) => item.id)
    expect(new Set(ids).size, 'item IDs are unique').toBe(ids.length)
    expect(
      ids.filter((id) => id.includes('/')),
      '"/" separates pack and item ID in progress keys',
    ).toEqual([])
    for (const group of pack.groups ?? []) {
      expect(new Set(group.items).size, `${group.id} lists items once`).toBe(group.items.length)
      expect(
        group.items.filter((id) => !ids.includes(id)),
        `${group.id} only refers to existing items`,
      ).toEqual([])
    }
  })

  it.each(packs)('$id keeps its published item IDs', (pack) => {
    const ids = pack.items.map((item) => item.id)
    const known = publishedIds[pack.id] ?? []
    expect(
      known.filter((id) => !ids.includes(id)),
      'removed IDs would orphan progress: set "retired": true instead',
    ).toEqual([])
    expect(
      ids.filter((id) => !known.includes(id)),
      'new IDs: run `npm run packs:publish-ids`',
    ).toEqual([])
  })
})

type Position = [lon: number, lat: number]

interface Feature {
  properties: { id: string; kind?: string }
  geometry: { type: string; coordinates: unknown[] }
}

function readGeometry(pack: Pack): Feature[] {
  return JSON.parse(readFileSync(`packs/${pack.geometry}`, 'utf8')).features
}

function positions({ geometry }: Feature): Position[] {
  const depth = { LineString: 0, MultiLineString: 1, Polygon: 1, MultiPolygon: 2 }[geometry.type]
  return geometry.coordinates.flat(depth) as Position[]
}

const berlin = { west: 13.08, south: 52.33, east: 13.77, north: 52.68 }
const germany = { west: 5.8, south: 47.2, east: 15.1, north: 55.1 }
const world = { west: -180, south: -90, east: 180, north: 90 }
const bounds: Record<string, typeof world> = {
  'berlin-ubahn': berlin,
  'berlin-sbahn': berlin,
  'german-states': germany,
  'german-districts': germany,
}

const withGeometry = packs.filter((pack) => pack.geometry)
const stationPacks = withGeometry.filter((pack) => pack.id.startsWith('berlin-'))
const areaPacks = withGeometry.filter((pack) => !stationPacks.includes(pack))

describe('pack geometry', () => {
  it.each(withGeometry)('$id lies where it should', (pack) => {
    const { west, south, east, north } = bounds[pack.id] ?? world
    const features = readGeometry(pack)
    const all: Position[] = pack.items.flatMap(({ coords }) => (coords ? [coords] : []))
    for (const feature of features) all.push(...positions(feature))
    expect(
      all.filter(([lon, lat]) => !(lon >= west && lon <= east && lat >= south && lat <= north)),
    ).toEqual([])
    expect(
      features
        .filter((feature) => positions(feature).length < 2)
        .map(({ properties }) => properties),
      'shapes are not empty',
    ).toEqual([])
  })

  it.each(areaPacks)('$id has one shape per item', (pack) => {
    const areas = readGeometry(pack).filter(({ properties }) => properties.kind !== 'background')
    expect(areas.map(({ properties }) => properties.id).sort()).toEqual(
      pack.items.map((item) => item.id).sort(),
    )
    expect(new Set(areas.map(({ geometry }) => geometry.type.replace('Multi', '')))).toEqual(
      new Set(['Polygon']),
    )
  })

  it.each(stationPacks)('$id has coordinates, QIDs and one line per group', (pack) => {
    const coords = new Map(pack.items.map((item) => [item.id, item.coords]))
    expect(pack.items.filter((item) => !item.coords || !item.wikidata)).toEqual([])
    expect(new Set(pack.items.map((item) => item.wikidata)).size).toBe(pack.items.length)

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

  it.each(withGeometry)('$id credits its sources', (pack) => {
    expect(pack.attribution).toBeTruthy()
  })

  it('credits German boundaries as their licence demands', () => {
    const credits = packs.filter(({ id }) => id.startsWith('german-')).map((p) => p.attribution)
    expect(credits).toHaveLength(2)
    for (const credit of credits) expect(credit).toMatch(/^© BKG \(\d{4}\) dl-de\/by-2-0/)
  })
})

it('has every country on one continent, and every district in one state', () => {
  for (const id of ['countries', 'german-districts']) {
    const pack = packs.find((candidate) => candidate.id === id)!
    expect(pack.groups!.flatMap(({ items }) => items).sort()).toEqual(
      pack.items.map((item) => item.id).sort(),
    )
  }
})
