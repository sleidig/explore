import { beforeEach, expect, it } from 'vitest'
import { NEW_TOPIC, useNoteForms } from '../composables/useNoteForms'
import { forgetDrafts } from '../drafts'

const note = { pack: 'p', subject: 's', topic: 't', text: 'Old', date: '2027-01-01', by: '' }

beforeEach(() => localStorage.clear())

it('opens forms with unsaved text again, each for its own list and subject', () => {
  const { open, update, addKey, editKey } = useNoteForms('space', 'p', 's')
  open(addKey('pack/t'), { topic: 't', text: '' })
  update(addKey('pack/t'), { text: 'New' })
  open(editKey('id'), { topic: 't', text: 'Old', base: note })
  update(editKey('id'), { text: 'Changed' })
  open(NEW_TOPIC, { topic: '', text: '' })
  update(NEW_TOPIC, { topic: 'Trains' })

  const again = useNoteForms('space', 'p', 's')
  expect(Object.fromEntries(again.forms)).toEqual({
    'add/pack/t': { topic: 't', text: 'New' },
    'edit/id': { topic: 't', text: 'Changed', base: note },
    [NEW_TOPIC]: { topic: 'Trains', text: '' },
  })
  expect(again.justOpened.value).toBeNull()
  expect(again.topics.value).toEqual(['t'])
  expect(again.edited.value).toEqual([['id', note]])
  for (const other of [
    useNoteForms('other', 'p', 's'),
    useNoteForms('space', 'p', 's2'),
    useNoteForms('space', 'p', 'S'),
  ]) {
    expect(other.forms.size).toBe(0)
  }
})

it('keeps nothing after closing, or when there is nothing to lose', () => {
  const { open, update, close, editKey } = useNoteForms('space', 'p', 's')
  open(editKey('id'), { topic: 't', text: 'Old', base: note })
  update(editKey('id'), { text: 'Changed' })
  update(editKey('id'), { text: 'Old ' })
  expect(localStorage).toHaveLength(0)
  update(editKey('id'), { text: 'Changed' })
  close(editKey('id'))
  expect(localStorage).toHaveLength(0)
})

it('forgets the drafts of a deleted list only', () => {
  for (const list of ['a', 'b']) {
    const { open, update } = useNoteForms(list, 'p', 's')
    open(NEW_TOPIC, { topic: '', text: '' })
    update(NEW_TOPIC, { text: 'x' })
  }
  forgetDrafts('a')
  expect(useNoteForms('a', 'p', 's').forms.size).toBe(0)
  expect(useNoteForms('b', 'p', 's').forms.size).toBe(1)
})

it('ignores damaged drafts', () => {
  localStorage.setItem('explore:draft/space/p/s/x', '{"topic":')
  localStorage.setItem('explore:draft/space/p/s/y', 'null')
  localStorage.setItem('explore:draft/space/p/s/z', '{"topic":"t","text":3}')
  expect(useNoteForms('space', 'p', 's').forms.size).toBe(0)
})
