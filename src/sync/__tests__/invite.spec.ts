import { describe, expect, it } from 'vitest'
import { ImportError } from '../envelope'
import { readInvite, toInviteLink } from '../invite'

const invite = {
  spaceId: '01234567-89ab-4cde-8f01-23456789abcd',
  secret: 'abcdefghijklmnop_-1234',
  name: 'Zoë & “Åse” + 1 #/x?',
}
const link = toInviteLink(invite, 'https://example.org/explore/')

describe('invite links', () => {
  it('are short and can be read again, also with text around them', () => {
    expect(link.length).toBeLessThan(250)
    expect(link).toMatch(/^https:\/\/example\.org\/explore\/#\/join\?id=/)
    expect(readInvite(link)).toEqual(invite)
    expect(readInvite(`Join us: ${link}. See you!`)).toEqual(invite)
  })

  it('are told apart from everything else', () => {
    expect(readInvite('something')).toBeNull()
    expect(readInvite('{"id":"x"}')).toBeNull()
    expect(readInvite('https://example.org/#/join?format=explore-list&id=1')).toBeNull()
  })

  it.each([link.slice(0, -12), link.replace('id=0', 'id='), link.replace('secret=', 'secret=%20')])(
    'are refused if they are damaged: %s',
    (text) => {
      expect(() => readInvite(text)).toThrow(new ImportError('damaged'))
    },
  )

  it('clean up the name', () => {
    expect(readInvite(toInviteLink({ ...invite, name: `a\n${'b'.repeat(500)}` }, ''))?.name).toBe(
      `a ${'b'.repeat(58)}`,
    )
    expect(readInvite(toInviteLink({ ...invite, name: '' }, ''))?.name).toBe('Unnamed list')
  })
})
