// The text file from which `packs:new` makes a pack, and which questions it leaves open. No network here.
import { normalise } from '../../src/packs/filter.ts'
import type { PackItem } from '../../src/packs/types.ts'
import { isPosition, isQid, slug, type Position } from './rules.ts'

/** What Wikidata knows about an item. */
export interface WikidataItem {
  qid: string
  /** In the chosen language. */
  label?: string
  english?: string
  description?: string
  coords: Position[]
  closed: boolean
}

/** An item found by name. */
export interface Hit {
  qid: string
  /** The name or alias that was found. */
  text: string
}

export interface Search {
  hits: Hit[]
  /** False if there are more items of this name than Wikidata was asked for. */
  complete: boolean
}

/** A line of the text file: `name | QID | longitude, latitude # comment`. Only one of the first two is needed. */
export interface Entry {
  name?: string
  /** NO_QID if there is none on purpose. */
  qid?: string
  coords?: Position
}

export const NO_QID = '-'

export function parseList(text: string): { entries: Entry[]; errors: string[] } {
  const entries: Entry[] = []
  const errors: string[] = []
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    const content = line.replace(/(^|\s)#(\s.*)?$/, '').trim()
    if (!content) continue
    const fields = content.split('|').map((field) => field.trim())
    if (isQid(fields[0]!)) fields.unshift('')
    const [name, qid, position, ...others] = fields
    const coords = position ? position.split(',').map(Number) : undefined
    const hasId = !qid || isQid(qid) || (qid === NO_QID && name)
    if (others.length || !(name || qid) || !hasId || (coords && !isPosition(coords))) {
      errors.push(
        `Line ${index + 1} is not "name | QID | longitude, latitude": ${content}. Use "-" if there is no QID`,
      )
    } else {
      entries.push({
        ...(name && { name }),
        ...(qid && { qid }),
        ...(coords && { coords: coords as Position }),
      })
    }
  }
  return { entries, errors }
}

/** Writes items of Wikidata as lines for the text file. */
export function formatList(items: WikidataItem[]): string {
  return items.map((item) => `${formatLine(item.label, item)}\n`).join('')
}

function formatLine(name: string | undefined, item: WikidataItem, coords?: Position): string {
  const fields = [name, item.qid, coords?.join(', ')].filter(Boolean).join(' | ')
  const about = [
    (!name || name !== item.label) && (item.label ?? item.english),
    item.closed && 'CLOSED',
    item.description,
  ]
  // A line break in a description would start a new entry.
  const comment = about.filter(Boolean).join(', ').replace(/\s+/g, ' ')
  return comment ? `${fields} # ${comment}` : fields
}

/** Items whose name is the same, apart from case, accents and punctuation. */
export const exactHits = (name: string, hits: Hit[]) =>
  hits.filter((hit) => normalise(hit.text) === normalise(name))

/** The one item of this name. Nothing if there are several: that is for a human to decide. */
export function onlyHit(name: string, { hits, complete }: Search): string | undefined {
  const exact = exactHits(name, hits)
  return complete && exact.length === 1 ? exact[0]!.qid : undefined
}

interface Known {
  language: string
  /** By name, for entries without a QID. */
  searches: Map<string, Search>
  /** By QID. */
  items: Map<string, WikidataItem>
}

interface Result {
  items: PackItem[]
  /** Have to be answered in the text file first. */
  questions: string[]
  /** Matched by name alone. */
  matched: string[]
}

/** Makes pack items of the entries. Never chooses between candidates, but asks. */
export function resolve(entries: Entry[], { language, searches, items }: Known): Result {
  const result: Result = { items: [], questions: [], matched: [] }
  for (const entry of entries) {
    const { name } = entry
    if (entry.qid === NO_QID) {
      result.items.push({ id: slug(name!), name: name!, ...pick(entry.coords) })
      continue
    }
    const search = searches.get(name!)
    const qid = entry.qid ?? (search && onlyHit(name!, search))
    if (!qid) {
      result.questions.push(askWhich(name!, language, search, items))
      continue
    }
    const item = items.get(qid)
    if (!item) {
      result.questions.push(
        `${qid} (${name ?? 'no name'}) is not in Wikidata, or was merged into another item:\n    https://www.wikidata.org/wiki/${qid}`,
      )
      continue
    }
    if (!entry.qid) result.matched.push(formatLine(name, item))
    const finalName = name ?? item.label
    if (!finalName) {
      const line = formatLine(item.english ?? '…', { ...item, english: undefined })
      result.questions.push(
        `${qid} has no name in "${language}". Write one before the QID, or remove the line:\n    ${line}\n    https://www.wikidata.org/wiki/${qid}`,
      )
      continue
    }
    if (!entry.coords && item.coords.length > 1) {
      const lines = item.coords.map((coords) => `\n    ${formatLine(finalName, item, coords)}`)
      result.questions.push(
        `"${finalName}" has several coordinates. Keep one of these lines:${lines.join('')}`,
      )
      continue
    }
    result.items.push({ id: qid, name: finalName, ...pick(entry.coords ?? item.coords[0]) })
  }
  return result
}

/** What is worth a look, but doesn't keep the pack from being used. */
export function findLoose(items: PackItem[]): string[] {
  const loose: string[] = []
  const line = ({ id, name }: PackItem) => `\n    ${name} | ${isQid(id) ? id : NO_QID}`
  const names = items.map((item) => item.name)
  const sameName = items.filter(({ name }) => names.indexOf(name) !== names.lastIndexOf(name))
  if (sameName.length) {
    loose.push(
      `Several items have the same name. Tell them apart, or remove one:${sameName.map(line).join('')}`,
    )
  }
  const nowhere = items.filter((item) => !item.coords)
  if (nowhere.length && nowhere.length < items.length) {
    loose.push(
      `${nowhere.length} items have no coordinates, so they are not on the map. Add "| longitude, latitude" to change that:${nowhere.map(line).join('')}`,
    )
  }
  return loose
}

const pick = (coords: Position | undefined) => coords && { coords }

const MAX_CANDIDATES = 10

function askWhich(
  name: string,
  language: string,
  search: Search | undefined,
  items: Map<string, WikidataItem>,
): string {
  const hits = search?.hits ?? []
  const exact = exactHits(name, hits)
  const shown = [...exact, ...hits.filter((hit) => !exact.includes(hit))]
  const lines = shown.slice(0, MAX_CANDIDATES).flatMap(({ qid }) => {
    const item = items.get(qid)
    return item ? [formatLine(name, item)] : []
  })
  if (shown.length > MAX_CANDIDATES) lines.push(`… and ${shown.length - MAX_CANDIDATES} more`)
  const query = new URLSearchParams({ search: name, uselang: language })
  lines.push(
    `Search: https://www.wikidata.org/w/index.php?${query}`,
    `Without a Wikidata item: ${name} | ${NO_QID}`,
  )
  const orMore = search?.complete === false ? ' or more' : ''
  const problem = exact.length
    ? `is the name of ${exact.length}${orMore} items. Use one of these lines`
    : hits.length
      ? 'was not found. Is it one of these?'
      : 'was not found'
  return `"${name}" ${problem}:${lines.map((line) => `\n    ${line}`).join('')}`
}
