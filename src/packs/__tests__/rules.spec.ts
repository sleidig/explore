import { describe, expect, it } from 'vitest'
import { checkPack, slug, type Feature } from '../../../packs/scripts/rules'
import type { Pack } from '../types'

const pack: Pack = {
  id: 'test',
  version: 1,
  title: 'Test',
  description: '',
  asOf: '2027-01',
  items: [
    { id: 'Q1', name: 'One' },
    { id: 'two', name: 'Two' },
  ],
}
const dots: Pack = {
  ...pack,
  items: [
    { id: 'Q1', name: 'One', coords: [13, 52] },
    { id: 'two', name: 'Two', coords: [14, 53] },
  ],
}
const withMap = { geometry: 'test.geojson', attribution: 'Made up' }

const ring = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 0],
]
const area = (id: string, kind?: 'background', corners = ring): Feature => ({
  type: 'Feature',
  properties: { id, ...(kind && { kind }) },
  geometry: { type: 'Polygon', coordinates: [corners] },
})
const line = (id: string): Feature => ({
  type: 'Feature',
  properties: { id, kind: 'line' },
  geometry: { type: 'LineString', coordinates: ring },
})

const errors = (changed: Partial<Pack>, features: Feature[] = [], published: string[] = []) =>
  checkPack({ ...pack, ...changed }, features, published).errors
const warnings = (changed: Partial<Pack>, features: Feature[] = []) =>
  checkPack({ ...pack, ...changed }, features).warnings

describe('checkPack', () => {
  const line1 = { id: 'l1', name: 'L1', items: ['two', 'Q1'] }

  it.each<[string, Partial<Pack>, Feature[]]>([
    ['a plain list', {}, []],
    ['dots', { items: dots.items }, []],
    ['dots on a background', { ...withMap, items: dots.items }, [area('city', 'background')]],
    ['areas', withMap, [area('Q1'), area('two'), area('sea', 'background')]],
    ['lines', { ...withMap, items: dots.items, groups: [line1] }, [line('l1')]],
  ])('accepts %s', (_, changed, features) => {
    expect(checkPack({ ...pack, ...changed }, features, ['Q1', 'two'])).toEqual({
      errors: [],
      warnings: [],
      unpublished: [],
    })
  })

  it.each<[string, Partial<Pack>]>([
    ['"changes" is taken', { id: 'changes' }],
    ['may only have a-z', { id: 'My pack' }],
    ['"version" must be', { version: 0 }],
    ['"title" is missing', { title: ' ' }],
    ['"asOf" must be', { asOf: '2027-13' }],
    ['no items', { items: [] }],
    ['"items" is missing', { items: undefined }],
    ['several items: Q1', { items: [...pack.items, { id: 'Q1', name: 'Again' }] }],
    ['no item IDs', { items: [{ id: 'a/b', name: 'A' }] }],
    ['no item IDs', { items: [{ id: 'Q064', name: 'A' }] }],
    ['no item IDs', { items: [{ id: '', name: 'A' }] }],
    ['no name: a', { items: [{ id: 'a', name: '' }] }],
    ['no Wikidata QIDs', { items: [{ id: 'a', name: 'A', wikidata: '64' }] }],
    ['same "wikidata"', { items: pack.items.map((item) => ({ ...item, wikidata: 'Q5' })) }],
    ['impossible "coords"', { items: [{ id: 'a', name: 'A', coords: [13, 152] }] }],
    ['several groups: l1', { groups: [line1, line1] }],
    ['more than once: two', { groups: [{ ...line1, items: ['two', 'two'] }] }],
    ["don't exist: x", { groups: [{ ...line1, items: ['x'] }] }],
    ['wrong colours', { groups: [{ ...line1, color: 'red' }] }],
  ])('finds: %s', (message, changed) => {
    expect(errors(changed)).toEqual([expect.stringContaining(message)])
  })

  it.each<[string, Partial<Pack>, Feature[]]>([
    ['"geometry" is missing', {}, [area('Q1'), area('two')]],
    ['"attribution" is missing', { geometry: 'a.geojson' }, [area('Q1'), area('two')]],
    ['no area: two', withMap, [area('Q1')]],
    ['no item of the same ID', withMap, [area('Q1'), area('two'), area('three')]],
    ['several areas', withMap, [area('Q1'), area('Q1'), area('two')]],
    ['empty', withMap, [area('Q1'), area('two', undefined, [])]],
    ['impossible positions', withMap, [area('Q1'), area('two', undefined, [[5e5, 5e6], ...ring])]],
    ['wrong type', withMap, [area('Q1'), { ...line('two'), properties: { id: 'two' } }]],
    ['only a background', withMap, [area('city', 'background')]],
    ['no line', { ...withMap, ...dots, groups: [line1, { ...line1, id: 'l2' }] }, [line('l1')]],
    ['no group', { ...withMap, ...dots, groups: [line1] }, [line('l1'), line('l2')]],
    ['either areas or lines', { ...withMap, ...dots, groups: [line1] }, [line('l1'), area('Q1')]],
    ['every item needs them', { ...withMap, groups: [line1] }, [line('l1')]],
  ])('finds in shapes: %s', (message, changed, features) => {
    expect(
      errors({ ...withMap, attribution: undefined, geometry: undefined, ...changed }, features),
    )
      // Exactly one message per mistake.
      .toEqual([expect.stringContaining(message)])
  })

  it('keeps published items, but needs no shape for retired ones', () => {
    expect(errors({}, [], ['Q1', 'gone'])).toEqual([expect.stringContaining('ticks are lost')])
    const items = [...pack.items, { id: 'gone', name: 'Gone', retired: true }]
    expect(errors({ ...withMap, items }, [area('Q1'), area('two')], ['Q1', 'gone'])).toEqual([])
    expect(checkPack(pack, [], ['Q1']).unpublished).toEqual(['two'])
  })

  it('warns about what may be a mistake', () => {
    const group = { id: 'g', name: 'G', items: ['Q1', 'two'] }
    expect(warnings({ groups: [{ ...group, color: '#f0d722' }] })).toEqual([
      expect.stringContaining('hard to read'),
    ])
    expect(warnings({ groups: [{ ...group, color: '#f0d722', textColor: '#111111' }] })).toEqual([])
    expect(warnings({ groups: [{ ...group, items: ['Q1'] }] })).toEqual([
      expect.stringContaining('in no group: Two'),
    ])
    expect(warnings({ items: [dots.items[0]!, pack.items[1]!] })).toEqual([
      expect.stringContaining('not on the map: Two'),
    ])
    expect(warnings({ items: pack.items.map((item) => ({ ...item, name: 'Same' })) })).toEqual([
      expect.stringContaining('the same name'),
    ])
  })

  it('shortens long lists', () => {
    const items = Array.from({ length: 12 }, (_, i) => ({ id: `i${i}`, name: '' }))
    expect(errors({ items })[0]).toMatch(/: i0, .*i9 and 2 more$/)
  })
})

it('makes slugs as in the Berlin packs', () => {
  expect(slug('Rüdesheimer Platz')).toBe('rudesheimer-platz')
  expect(slug('Kochstraße/Checkpoint Charlie')).toBe('kochstrasse-checkpoint-charlie')
  expect(slug(' Crème brûlée! ')).toBe('creme-brulee')
})
