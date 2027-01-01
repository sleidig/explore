// Starts a pack from packs/<id>.txt, a list of names, or of a kind of place in an area. See packs/GUIDE.md.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import process from 'node:process'
import { parseArgs } from 'node:util'
import type { Pack } from '../../src/packs/types.ts'
import {
  exactHits,
  findLoose,
  formatList,
  NO_QID,
  parseList,
  resolve,
  type Hit,
  type Search,
  type WikidataItem,
} from './list.ts'
import { isQid } from './rules.ts'
import {
  byName,
  downloadJson,
  packIds,
  parsePoint,
  queryWikidata,
  readPack,
  readShapes,
  writePack,
} from './shared.ts'

const usage = `Usage: npm run packs:new -- <id> [options]

Makes packs/<id>.json from packs/<id>.txt. That file has one item per line:
  Name                             looked up in Wikidata
  Name | Q123                      this Wikidata item
  Name | Q123 | 13.3777, 52.5163   also with longitude, latitude
  Name | -                         has no Wikidata item
  Name | Q123 # comment

Options:
  --class <QID>      Only items of this kind, e.g. Q33506 (museum)
  --in <QID>         Only items in this area or country, e.g. Q64 (Berlin)
                     If there is no packs/<id>.txt yet, --class and --in create it.
  --language <code>  For names and descriptions, e.g. de. Otherwise en
  --slugs            Don't look up names, but make the IDs of them
  --overwrite        Replace the items of an existing pack`

/** How many items to ask for at once. */
const BATCH = 300
/** Wikidata returns at most 50 names at once. Some names, such as of churches, have thousands. */
const MAX_PAGES = 4

async function main() {
  const { values: options, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      class: { type: 'string' },
      in: { type: 'string' },
      language: { type: 'string', default: 'en' },
      slugs: { type: 'boolean', default: false },
      overwrite: { type: 'boolean', default: false },
    },
  })
  const [id] = positionals
  const { language } = options
  const qids = [options.class, options.in].filter((qid) => qid !== undefined)
  if (positionals.length !== 1 || !/^[a-z0-9-]+$/.test(id!)) throw new Error(usage)
  if (!qids.every(isQid) || !/^[a-z]{2,3}(-[a-z]+)*$/.test(language)) throw new Error(usage)

  const existing = packIds().includes(id!) ? readPack(id!) : undefined
  if (existing && !options.overwrite) {
    throw new Error(
      `packs/${id}.json exists already. --overwrite replaces its items, and keeps everything else.`,
    )
  }

  const filter = [
    options.class && kindFilter(options.class),
    options.in && areaFilter(options.in),
  ].join('\n')
  const file = new URL(`../${id}.txt`, import.meta.url)
  if (!existsSync(file)) {
    if (!options.class || !options.in) {
      throw new Error(`There is no packs/${id}.txt. Write it, or use --class and --in.\n\n${usage}`)
    }
    const scope = await describe(qids, language)
    const [kind, area] = qids.map((qid) => scope.get(qid)?.label ?? scope.get(qid)?.english ?? qid)
    console.log(`Looking for "${kind}" in "${area}". This may take a minute.`)
    const found = await describe(await select(filter), language)
    if (!found.size) throw new Error('Nothing was found. Check both QIDs.')
    const sorted = [...found.values()]
      .map((item) => ({ ...item, name: item.label ?? item.english ?? item.qid }))
      .sort(byName(language))
    writeFileSync(file, formatList(sorted))
    console.log(`Created packs/${id}.txt with ${found.size} items.`)
  }

  const { entries, errors } = parseList(readFileSync(file, 'utf8'))
  if (errors.length) throw new Error(errors.join('\n'))
  if (options.slugs) for (const entry of entries) entry.qid ??= NO_QID

  const searches = new Map<string, Search>()
  for (const { name, qid } of entries) {
    if (!qid) searches.set(name!, await search(name!, language))
  }
  const hits = [...searches.values()].flatMap((result) => result.hits.map((hit) => hit.qid))
  const suitable = new Set(hits.length ? await select(`${filter}\n${NO_PAGES}`, hits) : [])
  for (const result of searches.values()) {
    result.hits = result.hits.filter((hit) => suitable.has(hit.qid))
  }
  const chosen = entries.flatMap(({ qid }) => (qid && qid !== NO_QID ? [qid] : []))
  const known = await describe([...chosen, ...suitable], language)

  const { items, questions, matched } = resolve(entries, { language, searches, items: known })
  if (matched.length) {
    console.log(`\nMatched by name, please check:`)
    for (const line of matched) console.log(`  ${line}`)
  }
  if (questions.length) {
    console.log(`\nTo decide:`)
    for (const question of questions) console.log(`  ${question}`)
    console.log(
      `\nNothing written yet: ${questions.length} open. Change packs/${id}.txt and run this again.`,
    )
    process.exitCode = 1
    return
  }

  const loose = findLoose(items)
  if (loose.length) console.log(`\nPlease check:`)
  for (const text of loose) console.log(`  ${text}`)

  console.log('')
  const hasCoords = items.some((item) => item.coords)
  const pack: Pack = {
    id: id!,
    version: 1,
    title: id!.charAt(0).toUpperCase() + id!.slice(1).replaceAll('-', ' '),
    description: `${items.length} ${hasCoords ? 'places' : 'items'}`,
    asOf: new Date().toISOString().slice(0, 7),
    ...(items.some(({ id, coords }) => coords && isQid(id)) && {
      attribution: 'Places: Wikidata (CC0).',
    }),
    ...existing,
    items,
  }
  writePack(pack, readShapes(pack))
  console.log(
    `Wrote packs/${id}.json. ${existing ? 'Increase its "version" if it is live.' : 'Now edit its title and description, see packs/GUIDE.md.'}`,
  )
}

// --- Wikidata ---

/** Items of a class or its subclasses. Listing the classes first is what makes this fast. */
const kindFilter = (qid: string) =>
  `{ SELECT DISTINCT ?class WHERE { ?class wdt:P279* wd:${qid} } } ?item wdt:P31 ?class.`

/** Items in an area, in areas inside of it, or in a country. */
const areaFilter = (qid: string) =>
  `{ ?item wdt:P17 wd:${qid} } UNION { ?item wdt:P131* wd:${qid}. hint:Prior hint:gearing "forward" }`

/** Leaves out pages that only list what has the same name. */
const NO_PAGES = 'FILTER NOT EXISTS { ?item wdt:P31 wd:Q4167410 }'

const toQid = (url: string) => url.split('/').pop()!

/** The QIDs that match a filter, out of these or of all. */
async function select(filter: string, qids?: string[]): Promise<string[]> {
  const found: string[] = []
  for (const batch of qids ? batches(qids) : [undefined]) {
    const values = batch ? valuesOf(batch) : ''
    const rows = await queryWikidata(
      `SELECT DISTINCT ?item WHERE { hint:Query hint:optimizer "None". ${values} ${filter} }`,
    )
    found.push(...rows.map(({ item }) => toQid(item!)))
  }
  return found
}

async function describe(qids: string[], language: string): Promise<Map<string, WikidataItem>> {
  const items = new Map<string, WikidataItem>()
  // "mul" are names that are the same in most languages.
  const text = (variable: string, property: string, code: string) =>
    `OPTIONAL { ?item ${property} ?${variable}. FILTER(LANG(?${variable}) = "${code}") }`
  for (const batch of batches(qids)) {
    const rows = await queryWikidata(`SELECT * WHERE { ${valuesOf(batch)}
      ?item wikibase:statements ?count.
      ${text('label', 'rdfs:label', language)} ${text('general', 'rdfs:label', 'mul')}
      ${text('english', 'rdfs:label', 'en')}
      ${text('description', 'schema:description', language)}
      ${text('englishDescription', 'schema:description', 'en')}
      OPTIONAL { ?item wdt:P625 ?point } OPTIONAL { ?item wdt:P576|wdt:P3999 ?end } }`)
    for (const row of rows) {
      const qid = toQid(row.item!)
      const item = items.get(qid) ?? {
        qid,
        label: row.label ?? row.general,
        english: row.english,
        description: row.description ?? row.englishDescription,
        coords: [],
        closed: !!row.end,
      }
      items.set(qid, item)
      // Anything else is an unknown value, or on another planet.
      const point = row.point?.startsWith('Point(') && parsePoint(row.point)
      if (point && !item.coords.some((known) => known.join() === point.join())) {
        item.coords.push(point)
      }
    }
  }
  return items
}

/** Finds items by name or alias. */
async function search(name: string, language: string): Promise<Search> {
  interface Answer {
    search: { id: string; match: { text: string } }[]
    'search-continue'?: number
  }
  const hits: Hit[] = []
  let next: number | undefined = 0
  for (let page = 0; page < MAX_PAGES && next !== undefined; page++) {
    const query = new URLSearchParams({
      ...{ action: 'wbsearchentities', format: 'json', type: 'item', limit: '50' },
      ...{ search: name, language, uselang: language, continue: String(next) },
    })
    const answer: Answer = await downloadJson(`https://www.wikidata.org/w/api.php?${query}`)
    const found = answer.search.map(({ id, match }) => ({ qid: id, text: match.text }))
    hits.push(...found)
    // The same names come first.
    next = exactHits(name, found).length ? answer['search-continue'] : undefined
  }
  return { hits, complete: next === undefined }
}

const valuesOf = (qids: string[]) => `VALUES ?item { ${qids.map((qid) => `wd:${qid}`).join(' ')} }`

function batches(qids: string[]): string[][] {
  const unique = [...new Set(qids)].sort()
  return Array.from({ length: Math.ceil(unique.length / BATCH) }, (_, index) =>
    unique.slice(index * BATCH, (index + 1) * BATCH),
  )
}

try {
  await main()
} catch (error) {
  console.error((error as Error).message)
  process.exitCode = 1
}
