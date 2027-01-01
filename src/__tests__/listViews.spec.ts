import { describe, expect, it } from 'vitest'
import { firstView, queryFor, viewIn, viewsOf } from '@/listViews'
import type { Pack } from '@/packs/types'
import type { FocusEntry } from '@/sync/space'

const plain: Pack = {
  ...{ id: 'p', version: 1, title: 'P', description: '', asOf: '2027-01' },
  items: [{ id: 'a', name: 'A', coords: [1, 2] }],
}
const pages: Pack = { ...plain, topics: [{ id: 't', name: 'T' }] }
const withoutMap: Pack = { ...pages, items: [{ id: 'a', name: 'A' }] }

const focus = (key: string, on = true): ReadonlyMap<string, FocusEntry> =>
  new Map([[key, { on, date: '2027-01-01', by: '' }]])

it('has "Now" only for packs with pages', () => {
  expect(viewsOf(plain)).toEqual(['all', 'map'])
  expect(viewsOf(pages)).toEqual(['now', 'all', 'map'])
  expect(viewsOf(withoutMap)).toEqual(['now', 'all'])
})

describe('the view in the address', () => {
  it('is what was chosen', () => {
    for (const view of viewsOf(pages)) expect(viewIn(pages, queryFor(pages, view))).toBe(view)
    for (const view of viewsOf(plain)) expect(viewIn(plain, queryFor(plain, view))).toBe(view)
    expect(queryFor(plain, 'all')).toEqual({})
  })

  it('is left open only for packs with pages', () => {
    expect(viewIn(pages, {})).toBeUndefined()
    expect(viewIn(plain, {})).toBe('all')
  })

  it('is the whole list for regions, and for what a pack does not have', () => {
    expect(viewIn(pages, { region: 'r', view: 'now' })).toBe('all')
    expect(viewIn(pages, { region: 'r' })).toBe('all')
    expect(viewIn(plain, { view: 'now' })).toBe('all')
    expect(viewIn(withoutMap, { view: 'map' })).toBe('all')
    expect(viewIn(pages, { view: 'other' })).toBe('all')
  })
})

it('starts with what is in focus, if anything in this pack is', () => {
  expect(firstView(pages, focus('p/a'))).toBe('now')
  expect(firstView(pages, new Map())).toBe('all')
  expect(firstView(pages, focus('p/a', false))).toBe('all')
  expect(firstView(pages, focus('p/unknown'))).toBe('all')
  expect(firstView(pages, focus('other/a'))).toBe('all')
  expect(firstView(plain, focus('p/a'))).toBe('all')
})
