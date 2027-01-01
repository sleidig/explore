import { describe, expect, it } from 'vitest'
import { addIncoming, incomingText, withoutKeys, type Incoming } from '@/incoming'
import type { Pack } from '@/packs/types'
import type { ProgressEntry } from '@/sync/space'

const items = ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id.toUpperCase() }))
const pack: Pack = { id: 'p', version: 1, title: 'P', description: '', asOf: '2026-12', items }

type State = Record<string, ProgressEntry>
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
  return incomingText(incoming, [pack], maps.at(-1)!)
}

describe('the message about changes by others', () => {
  it('names the person and the place', () => {
    expect(text({}, { 'p/a': ticked() })).toBe('Alex explored A')
    expect(text({ 'p/a': ticked('Kim') }, { 'p/a': unticked() })).toBe('Alex unticked A')
    expect(text({}, { 'p/a': ticked('') })).toBe('Someone explored A')
  })

  it('sums up several changes', () => {
    const [a, b, c, d] = ['p/a', 'p/b', 'p/c', 'p/d'] as const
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
    expect(text({}, { 'p/a': ticked() }, {})).toBeNull()
    const mine = { 'p/a': ticked('Kim', '2026-05-17') }
    expect(text(mine, { 'p/a': unticked() }, mine)).toBeNull()
  })

  it('says who has undone a first tick later on', () => {
    expect(text({ 'p/a': ticked() }, {})).toBe('Alex unticked A')
  })

  it('leaves out what nobody can see in the list', () => {
    expect(text({}, { 'p/unknown': ticked(), 'other/a': ticked() })).toBeNull()
    expect(text({}, { 'p/a': unticked() })).toBeNull()
    expect(text({ 'p/a': unticked() }, { 'p/a': unticked('Kim') })).toBeNull()
    expect(text({ 'p/a': ticked() }, { 'p/a': { ...ticked(), time: '12:00:00' } })).toBeNull()
  })

  it('leaves out places that were changed here since', () => {
    const entries = new Map([['p/a', ticked()]])
    const incoming = addIncoming(new Map(), ['p/a'], new Map(), entries)
    expect(incomingText(withoutKeys(incoming, ['p/a']), [pack], entries)).toBeNull()
  })
})
