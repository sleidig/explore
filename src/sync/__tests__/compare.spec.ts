import { expect, it } from 'vitest'
import * as Y from 'yjs'
import { compare, hasChanges } from '../compare'
import { initSpace, spaceMaps, type ProgressEntry } from '../space'

function list(entry: ProgressEntry): Y.Doc {
  const doc = new Y.Doc()
  initSpace(doc, 'List', [], '2026-12-12')
  spaceMaps(doc).progress.set('p/a', entry)
  return doc
}

it('counts changed dates, but not who changed them', () => {
  const ticked = { done: true, date: '2026-12-31', time: '12:00:00', by: 'Alex' }
  const edited = { date: '2027-01-02', by: 'Kim' }
  const changes = compare(list(ticked), list({ ...ticked, date: '2019-07-03', edited }))
  expect(changes).toMatchObject({ added: 0, changed: 1, unticked: 0 })
  expect(hasChanges(compare(list(ticked), list({ ...ticked, edited })))).toBe(false)
})
