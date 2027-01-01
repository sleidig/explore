import { describe, expect, it } from 'vitest'
import { addIncoming, incomingChanges, incomingText, withoutKeys, type Incoming } from '@/incoming'
import type { Pack } from '@/packs/types'
import type { FocusEntry, Note, ProgressEntry, SharedEntry } from '@/sync/space'

const items = ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id.toUpperCase() }))
const pack: Pack = { id: 'p', version: 1, title: 'P', description: '', asOf: '2026-12', items }

/** Like `pack`, but with pages. */
const paged: Pack = { ...pack, id: 'q', topics: [{ id: 't', name: 'T' }] }

type State = Record<string, SharedEntry>
const ticked = (by = 'Alex', date = '2026-12-31'): ProgressEntry => ({ done: true, date, by })
const unticked = (by = 'Alex'): ProgressEntry => ({ ...ticked(by), done: false })

/** What the message says after the list went through these states because of others. */
function text(...states: State[]): string | null {
  const maps = states.map((state) => new Map(Object.entries(state)))
  let incoming: Incoming = new Map()
  for (let i = 1; i < maps.length; i++) {
    const keys = new Set([...maps[i - 1]!.keys(), ...maps[i]!.keys()])
    incoming = addIncoming(incoming, keys, maps[i - 1]!, maps[i]!)
  }
  return incomingText(incomingChanges(incoming, [pack, paged], maps.at(-1)!))
}

describe('the message about changes by others', () => {
  it('names the person and the place', () => {
    expect(text({}, { 'progress/p/a': ticked() })).toBe('Alex explored A')
    expect(text({ 'progress/p/a': ticked('Kim') }, { 'progress/p/a': unticked() })).toBe(
      'Alex unticked A',
    )
    expect(text({}, { 'progress/p/a': ticked('') })).toBe('Someone explored A')
  })

  it('sums up several changes', () => {
    const [a, b, c, d] = ['progress/p/a', 'progress/p/b', 'progress/p/c', 'progress/p/d'] as const
    expect(text({}, { [a]: ticked() }, { [a]: ticked(), [b]: ticked() })).toBe(
      '2 changes from Alex',
    )
    expect(text({}, { [a]: ticked(), [b]: ticked('Kim') })).toBe('2 changes from Alex and Kim')
    expect(text({}, { [a]: ticked(), [b]: ticked('') })).toBe('2 changes from Alex and others')
    expect(text({}, { [a]: ticked(''), [b]: ticked('') })).toBe('2 changes from others')
    expect(
      text({}, { [a]: ticked(), [b]: ticked('Kim'), [c]: ticked('Sam'), [d]: ticked('Kim') }),
    ).toBe('4 changes from Alex and others')
  })

  it('leaves out what was undone right away', () => {
    expect(text({}, { 'progress/p/a': ticked() }, {})).toBeNull()
    const mine = { 'progress/p/a': ticked('Kim', '2026-05-17') }
    expect(text(mine, { 'progress/p/a': unticked() }, mine)).toBeNull()
  })

  it('says who has undone a first tick later on', () => {
    expect(text({ 'progress/p/a': ticked() }, {})).toBe('Alex unticked A')
  })

  it('leaves out what nobody can see in the list', () => {
    expect(text({}, { 'progress/p/unknown': ticked(), 'progress/other/a': ticked() })).toBeNull()
    expect(text({}, { 'progress/p/a': unticked() })).toBeNull()
    expect(text({ 'progress/p/a': unticked() }, { 'progress/p/a': unticked('Kim') })).toBeNull()
    expect(
      text({ 'progress/p/a': ticked() }, { 'progress/p/a': { ...ticked(), time: '12:00:00' } }),
    ).toBeNull()
  })

  it('leaves out places that were changed here since', () => {
    const entries = new Map([['progress/p/a', ticked()]])
    const incoming = addIncoming(new Map(), ['progress/p/a'], new Map(), entries)
    expect(incomingChanges(withoutKeys(incoming, ['progress/p/a']), [pack], entries)).toEqual([])
  })

  it('tells about changed dates, unless the place is new here anyway', () => {
    const key = 'progress/p/a'
    const edited = { date: '2026-12-31', time: '12:00:00', by: 'Kim' }
    const redated = { ...ticked('Alex', '2019-07-03'), edited }
    expect(text({ [key]: ticked() }, { [key]: redated })).toBe('Kim changed the date of A')
    expect(
      text({ [key]: ticked() }, { [key]: { ...redated, edited: { ...edited, by: '' } } }),
    ).toBe('Someone changed the date of A')
    expect(text({}, { [key]: redated })).toBe('Alex explored A')
    expect(text({}, { [key]: ticked() }, { [key]: redated })).toBe('Alex explored A')
    expect(text({ [key]: unticked() }, { [key]: redated })).toBe('Alex explored A')
    expect(text({ [key]: redated }, { [key]: unticked() })).toBe('Alex unticked A')
    // Undone right away, or nothing that anyone could see.
    expect(text({ [key]: ticked() }, { [key]: redated }, { [key]: ticked() })).toBeNull()
    expect(text({ [key]: ticked() }, { [key]: { ...ticked(), edited } })).toBeNull()
  })

  const note = (text: string, edited?: Note['edited']): Note => ({
    ...{ pack: 'q', subject: 'a', topic: 't', text, date: '2026-12-31', by: 'Alex' },
    ...(edited && { edited }),
  })
  const edit = { date: '2026-12-31', by: 'Kim' }
  const focus = (on: boolean, by = 'Alex'): FocusEntry => ({ on, date: '2026-12-31', by })

  it('tells about notes', () => {
    expect(text({}, { 'notes/1': note('Hi') })).toBe('Alex added a note about A')
    expect(text({ 'notes/1': note('Hi') }, { 'notes/1': note('Hello', edit) })).toBe(
      'Kim edited a note about A',
    )
    // Edited before anyone else saw it.
    expect(text({}, { 'notes/1': note('Hi', edit) })).toBe('Alex added a note about A')
    expect(text({}, { 'notes/1': note('Hi'), 'notes/2': note('Ho') })).toBe('2 changes from Alex')
  })

  it('says nothing about notes that are deleted, come back or look the same', () => {
    const before = { 'notes/1': note('Hi') }
    expect(text(before, {})).toBeNull()
    expect(text(before, {}, before)).toBeNull()
    expect(text({}, before, {})).toBeNull()
    expect(
      text(before, { 'notes/1': note('Ho', edit) }, { 'notes/1': note('Hi', edit) }),
    ).toBeNull()
  })

  it('tells about the focus, unless it is undone right away', () => {
    const key = 'focus/q/a'
    expect(text({}, { [key]: focus(true) })).toBe('Alex set the focus on A')
    expect(text({ [key]: focus(true) }, { [key]: focus(false, '') })).toBe(
      'Someone ended the focus on A',
    )
    expect(text({ [key]: focus(true) }, {})).toBe('Alex ended the focus on A')
    expect(text({}, { [key]: focus(true) }, {})).toBeNull()
    expect(text({}, { [key]: focus(false) })).toBeNull()
  })

  it('sums up different kinds of changes', () => {
    const changes = { 'notes/1': note('Hi'), 'focus/q/a': focus(true, 'Kim') }
    expect(text({}, { 'progress/q/a': ticked(), ...changes })).toBe('3 changes from Alex and Kim')
  })

  it('leaves out notes and focus in packs without pages', () => {
    const changes = { 'notes/1': { ...note('Hi'), pack: 'p' }, 'focus/p/a': focus(true) }
    expect(text({}, changes)).toBeNull()
  })
})
