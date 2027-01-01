import { describe, expect, it } from 'vitest'
import {
  findLoose,
  formatList,
  onlyHit,
  parseList,
  resolve,
  type Search,
  type WikidataItem,
} from '../../../packs/scripts/list'

const wikidataItem = (qid: string, more: Partial<WikidataItem> = {}): WikidataItem => ({
  qid,
  label: `Name of ${qid}`,
  coords: [],
  closed: false,
  ...more,
})

describe('parseList', () => {
  it('reads names, QIDs, coordinates and comments', () => {
    const text = `# Museums

      Altes Museum
      Bode-Museum | Q157825 # on an island
      Track #1 | - \r
      Q5 # only a QID
      Somewhere | Q6 | -13.5, 52.25`
    expect(parseList(text)).toEqual({
      entries: [
        { name: 'Altes Museum' },
        { name: 'Bode-Museum', qid: 'Q157825' },
        { name: 'Track #1', qid: '-' },
        { qid: 'Q5' },
        { name: 'Somewhere', qid: 'Q6', coords: [-13.5, 52.25] },
      ],
      errors: [],
    })
  })

  it.each(['A | 123', 'A | Q1 | 200, 5', 'A | Q1 | 5', 'A | Q1 | 5, 5 | 5', '| -', '|'])(
    'refuses %j',
    (line) => {
      const { entries, errors } = parseList(`Fine\n${line}`)
      expect(entries).toHaveLength(1)
      expect(errors).toEqual([expect.stringContaining('Line 2')])
    },
  )

  it('reads what formatList writes', () => {
    const items = [
      wikidataItem('Q1', { label: 'A', description: 'two\nlines # and a hash', closed: true }),
      wikidataItem('Q2', { label: undefined, english: 'Two' }),
    ]
    const text = formatList(items)
    expect(text).toBe('A | Q1 # CLOSED, two lines # and a hash\nQ2 # Two\n')
    expect(parseList(text).entries).toEqual([{ name: 'A', qid: 'Q1' }, { qid: 'Q2' }])
  })
})

describe('onlyHit', () => {
  const search = (...texts: string[]): Search => ({
    hits: texts.map((text, index) => ({ qid: `Q${index + 1}`, text })),
    complete: true,
  })

  it('takes the only item of a name, whatever its case and accents', () => {
    expect(onlyHit('cafe museum', search('Café-Museum', 'Café-Museum Nord'))).toBe('Q1')
  })

  it('never chooses', () => {
    expect(onlyHit('A', search('A', 'A'))).toBeUndefined()
    expect(onlyHit('A', search('A in B'))).toBeUndefined()
    expect(onlyHit('A', search())).toBeUndefined()
    expect(onlyHit('A', { ...search('A'), complete: false })).toBeUndefined()
  })
})

describe('resolve', () => {
  const known = {
    language: 'de',
    searches: new Map<string, Search>([
      ['Clear', { hits: [{ qid: 'Q1', text: 'Clear' }], complete: true }],
      [
        'Twice',
        {
          hits: [
            { qid: 'Q2', text: 'Twice' },
            { qid: 'Q3', text: 'twice' },
          ],
          complete: true,
        },
      ],
      ['Unknown', { hits: [], complete: true }],
    ]),
    items: new Map(
      [
        wikidataItem('Q1', { coords: [[13, 52]], description: 'a place' }),
        wikidataItem('Q2', { description: 'in Berlin' }),
        wikidataItem('Q3'),
        wikidataItem('Q4', {
          coords: [
            [1, 2],
            [3, 4],
          ],
        }),
        wikidataItem('Q5', { label: undefined, english: 'Five' }),
      ].map((item) => [item.qid, item]),
    ),
  }

  it('makes items, with the names of the file first', () => {
    const entries = [
      { name: 'Clear' },
      { name: 'Own name', qid: 'Q4', coords: [3, 4] as [number, number] },
      { qid: 'Q3' },
      { name: 'Grüne Soße', qid: '-' },
    ]
    expect(resolve(entries, known)).toEqual({
      items: [
        { id: 'Q1', name: 'Clear', coords: [13, 52] },
        { id: 'Q4', name: 'Own name', coords: [3, 4] },
        { id: 'Q3', name: 'Name of Q3' },
        { id: 'grune-sosse', name: 'Grüne Soße' },
      ],
      matched: ['Clear | Q1 # Name of Q1, a place'],
      questions: [],
    })
  })

  it.each([
    [{ name: 'Twice' }, ['is the name of 2 items', 'Twice | Q2 # Name of Q2, in Berlin', '| Q3']],
    [{ name: 'Unknown' }, ['was not found', 'search=Unknown', 'Unknown | -']],
    [{ qid: 'Q4' }, ['several coordinates', 'Name of Q4 | Q4 | 1, 2', 'Name of Q4 | Q4 | 3, 4']],
    [{ qid: 'Q5' }, ['no name in "de"', 'Five | Q5']],
    [{ name: 'Gone', qid: 'Q9' }, ['not in Wikidata']],
  ])('asks about %j instead of guessing', (entry, texts) => {
    const { items, questions } = resolve([entry], known)
    expect(items).toEqual([])
    expect(questions).toHaveLength(1)
    for (const text of texts) expect(questions[0]).toContain(text)
  })
})

it('points out items without coordinates and with the same name', () => {
  const coords: [number, number] = [1, 2]
  expect(findLoose([{ id: 'Q1', name: 'A', coords }])).toEqual([])
  expect(findLoose([{ id: 'soup', name: 'Soup' }])).toEqual([])
  expect(
    findLoose([
      { id: 'Q1', name: 'A', coords },
      { id: 'Q2', name: 'A', coords },
      { id: 'b', name: 'B' },
    ]),
  ).toEqual([
    expect.stringMatching(/same name.*\n {4}A \| Q1\n {4}A \| Q2$/),
    expect.stringMatching(/^1 items have no coordinates.*\n {4}B \| -$/),
  ])
})
