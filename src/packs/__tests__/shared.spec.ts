// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchPatiently, finder } from '../../../packs/scripts/shared'

describe('fetchPatiently', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  /** Answers in this order, the last one for good. Returns how long it waited, in seconds. */
  async function run(...answers: [status: number, retryAfter?: string][]) {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    const fetch = vi.fn(async () => {
      const [status, after] = answers.length > 1 ? answers.shift()! : answers[0]!
      return new Response('', { status, headers: after ? { 'Retry-After': after } : {} })
    })
    vi.stubGlobal('fetch', fetch)
    const waits: number[] = []
    const wait = async (milliseconds: number) => waits.push(milliseconds / 1000)
    const { status } = await fetchPatiently('https://example.org/a', {}, wait)
    expect(log).toHaveBeenCalledTimes(waits.length)
    expect(fetch).toHaveBeenCalledTimes(waits.length + 1)
    return { status, waits }
  }

  it('waits as long as the server asks for', async () => {
    vi.useFakeTimers({ now: new Date('2027-01-01T12:00:00Z'), toFake: ['Date'] })
    expect(await run([429, '7'], [503, 'Fri, 01 Jan 2027 12:00:30 GMT'], [200])).toEqual({
      status: 200,
      waits: [7, 30],
    })
  })

  it('waits longer each time if the server does not say, and gives up in the end', async () => {
    expect(await run([429])).toEqual({ status: 429, waits: [5, 10, 20, 40] })
  })

  it('does not wait for very long, or after other errors', async () => {
    expect(await run([429, '3600'])).toEqual({ status: 429, waits: [] })
    expect(await run([500])).toEqual({ status: 500, waits: [] })
  })
})

it('finds the only item of a code, and says what is wrong otherwise', () => {
  const rows = ['Q1', 'Q2', 'Q3'].map((qid, i) => ({
    key: ['a', 'b', 'b'][i]!,
    item: `http://www.wikidata.org/entity/${qid}`,
  }))
  const find = finder(rows, { c: 'Q4' })
  expect(find('a')).toBe('Q1')
  expect(find('c')).toBe('Q4')
  expect(() => find('b')).toThrow('2 items for "b"')
  expect(() => find('x')).toThrow('0 items for "x"')
  expect(() => find(undefined as unknown as string)).toThrow('is missing')
})
