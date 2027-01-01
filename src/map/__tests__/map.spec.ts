import { describe, expect, it } from 'vitest'
import type { Feature, Position } from 'geojson'
import type { Pack } from '@/packs/types'
import { focusBox, joinBoxes, type Box } from '../box'
import { splitLinks } from '../credit'
import { distanceToPath, pickNearest } from '../pick'
import { findPlaces, pointInside } from '../places'
import { hasMap, sortShapes } from '../shapes'

const square = (west: number, south: number, size: number): Position[] => [
  [west, south],
  [west + size, south],
  [west + size, south + size],
  [west, south + size],
  [west, south],
]

const pack: Pack = {
  id: 'test',
  version: 1,
  title: 'Test',
  description: '',
  asOf: '2027-01',
  items: [
    { id: 'france', name: 'France' },
    { id: 'malta', name: 'Malta', coords: [14, 36] },
    { id: 'unknown', name: 'Nowhere' },
  ],
}

describe('joinBoxes', () => {
  it('surrounds all boxes', () => {
    expect(
      joinBoxes([
        [0, 0, 1, 1],
        [5, -2, 6, 0],
      ]),
    ).toEqual([0, -2, 6, 1])
    expect(joinBoxes([])).toBeUndefined()
  })

  it('crosses the date line if that is shorter', () => {
    const fiji: Box = [177, -19, 179, -16]
    const samoa: Box = [-173, -14, -171, -13]
    const australia: Box = [113, -39, 153, -10]
    expect(joinBoxes([samoa, fiji, australia])).toEqual([113, -39, 189, -10])
  })

  it('is never wider than the world', () => {
    const box = joinBoxes([
      [-180, -50, 180, 70],
      [-10, 0, 10, 5],
    ])
    expect(box).toEqual([-180, -50, 180, 70])
  })
})

describe('focusBox', () => {
  const small = Array.from({ length: 10 }, (_, i): Box => [i * 5, 40, i * 5 + 5, 50])
  const russia: Box = [27, 41, 180, 77]

  it('leaves out one place that is far wider than many others together', () => {
    expect(focusBox([...small, russia])).toEqual([0, 40, 50, 50])
  })

  it('shows everything otherwise', () => {
    expect(focusBox([russia])).toEqual(russia)
    expect(focusBox([small[0]!, small[1]!, russia])).toEqual([0, 40, 180, 77])
    expect(focusBox(small)).toEqual([0, 40, 50, 50])
  })
})

describe('findPlaces', () => {
  const features: Feature[] = [
    {
      type: 'Feature',
      properties: { id: 'france' },
      geometry: { type: 'MultiPolygon', coordinates: [[square(-54, 2, 3)], [square(-5, 42, 10)]] },
    },
    {
      type: 'Feature',
      properties: { id: 'malta' },
      geometry: { type: 'Polygon', coordinates: [square(14, 35.5, 0.5)] },
    },
  ]
  const places = findPlaces(pack, sortShapes(features).areas)

  it('uses the largest part of an area', () => {
    expect(places[0]).toMatchObject({ point: [0, 47], hasDot: false, box: [-5, 42, 5, 52] })
  })

  it('puts a dot where the coordinates are', () => {
    expect(places[1]).toMatchObject({ point: [14, 36], hasDot: true, box: [14, 35.5, 14.5, 36] })
  })

  it('leaves out items without any location', () => {
    expect(places.map((place) => place.name)).toEqual(['France', 'Malta'])
  })

  it('puts names inside of bent areas and beside holes', () => {
    const bent = [
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
      [0, 9],
      [8, 9],
      [8, 1],
      [0, 1],
      [0, 0],
    ]
    expect(pointInside([bent])).toEqual([9, 5])
    expect(pointInside([square(0, 0, 10), square(2, 2, 6)])).toEqual([1, 5])
  })
})

it('sorts shapes by kind', () => {
  const feature = (id: string, kind?: string) =>
    ({ type: 'Feature', properties: { id, kind }, geometry: {} }) as unknown as Feature
  const shapes = sortShapes([feature('a'), feature('b', 'line'), feature('c', 'background')])
  expect(shapes.areas.map((area) => area.properties.id)).toEqual(['a'])
  expect(shapes.lines.map((line) => line.properties.id)).toEqual(['b'])
  expect(shapes.background.map((area) => area.properties.id)).toEqual(['c'])
})

it('offers a map for packs with coordinates or shapes', () => {
  const items = [{ id: 'a', name: 'A' }]
  expect(hasMap(pack)).toBe(true)
  expect(hasMap({ ...pack, items })).toBe(false)
  expect(hasMap({ ...pack, items, geometry: 'a.geojson' })).toBe(true)
})

describe('pickNearest', () => {
  const area = (id: string, distance: number) => ({ id, hasDot: false, distance })
  const dot = (id: string, distance: number) => ({ id, hasDot: true, distance })

  it('takes the nearest place within reach', () => {
    expect(pickNearest([dot('a', 20), dot('b', 15)])).toBe('b')
    expect(pickNearest([dot('a', 8), dot('b', 3)])).toBe('b')
    expect(pickNearest([area('a', 21), area('b', 23)])).toBe('a')
    expect(pickNearest([dot('a', 23)])).toBeNull()
    expect(pickNearest([])).toBeNull()
  })

  it('prefers a dot to the area around it only if the tap was close', () => {
    expect(pickNearest([area('italy', 0), dot('vatican', 9)])).toBe('vatican')
    expect(pickNearest([area('italy', 0), dot('vatican', 15)])).toBe('italy')
  })
})

it('measures the distance to a line', () => {
  const path = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 10, y: 10 },
  ]
  expect(distanceToPath({ x: 5, y: 3 }, path)).toBe(3)
  expect(distanceToPath({ x: 13, y: 14 }, path)).toBe(5)
})

it('turns only web addresses into links', () => {
  expect(splitLinks('© BKG (https://a.example/by-2-0), see https://b.example/x.pdf.')).toEqual([
    { text: '© BKG (' },
    { text: 'a.example', url: 'https://a.example/by-2-0' },
    { text: '), see ' },
    { text: 'b.example', url: 'https://b.example/x.pdf' },
    { text: '.' },
  ])
  expect(splitLinks('<b>javascript:alert(1)</b>')).toEqual([{ text: '<b>javascript:alert(1)</b>' }])
})
