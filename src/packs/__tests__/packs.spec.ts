import { describe, expect, it } from 'vitest'
import { packs } from '..'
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
