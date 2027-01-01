// Steps that the pack generators have in common.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import type { Pack, PackGroup } from '../../src/packs/types.ts'
import { checkPack, contrast, type Feature, type Position, type Report } from './rules.ts'

export type { Feature, Position } from './rules.ts'

const MAPSHAPER = 'mapshaper@0.8.23'
const packsDir = new URL('../', import.meta.url)
const publishedIds = new URL('../src/packs/__tests__/published-ids.json', packsDir)
const temporaryDir = mkdtempSync(join(tmpdir(), 'packs-'))
process.on('exit', () => rmSync(temporaryDir, { recursive: true }))
const cacheDir =
  process.env.PACKS_CACHE ?? fileURLToPath(new URL('../node_modules/.cache/packs/', packsDir))

// --- Fetching ---

const MAX_TRIES = 5
const MAX_WAIT_SECONDS = 120

/** Like `fetch`, but if the server is busy or has had too many requests, waits as long as it asks for. */
export async function fetchPatiently(
  url: string,
  options?: RequestInit,
  wait: (milliseconds: number) => Promise<unknown> = sleep,
): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(url, options)
    if (![429, 503].includes(response.status) || attempt === MAX_TRIES) return response
    const seconds = retryAfter(response) ?? 5 * 2 ** (attempt - 1)
    if (seconds > MAX_WAIT_SECONDS) return response
    console.log(`${new URL(url).host} is busy (${response.status}). Waiting for ${seconds} s …`)
    await wait(seconds * 1000)
  }
}

/** In seconds. The header has either a number of them, or a date. */
function retryAfter({ headers }: Response): number | undefined {
  const value = headers.get('Retry-After')
  if (!value) return undefined
  const seconds = /^\d+$/.test(value) ? Number(value) : (Date.parse(value) - Date.now()) / 1000
  return Number.isNaN(seconds) ? undefined : Math.max(1, Math.ceil(seconds))
}

/** Downloads a file once and returns its path. Delete the cache folder to get newer data. */
export async function download(url: string, body?: URLSearchParams): Promise<string> {
  const key = createHash('sha256')
    .update(`${url} ${body ?? ''}`)
    .digest('hex')
    .slice(0, 16)
  const extension = /\.\w+$/.exec(new URL(url).pathname)?.[0] ?? '.json'
  const path = join(cacheDir, key + extension)
  if (existsSync(path)) return path

  const response = await fetchPatiently(url, {
    method: body ? 'POST' : 'GET',
    body,
    headers: {
      'User-Agent': 'checklist-pack-builder/1.0',
      Accept: 'application/json, application/sparql-results+json, */*',
    },
  })
  if (!response.ok)
    throw new Error(`${response.status} for ${url}. Try again later, or ask for less at once`)
  mkdirSync(cacheDir, { recursive: true })
  // Renamed at the end, so that an interrupted download never counts as complete.
  writeFileSync(`${path}.part`, Buffer.from(await response.arrayBuffer()))
  renameSync(`${path}.part`, path)
  return path
}

export async function downloadJson<T>(url: string, body?: URLSearchParams): Promise<T> {
  const path = await download(url, body)
  try {
    return readJson(path)
  } catch {
    // Wikidata reports success and sends half an answer if a query takes too long.
    rmSync(path)
    throw new Error(`Incomplete answer from ${url}. Try again later, or ask for less at once`)
  }
}

function readJson<T>(path: string | URL): T {
  return JSON.parse(readFileSync(path, 'utf8'))
}

// --- Wikidata ---

export async function queryWikidata(query: string): Promise<Record<string, string>[]> {
  type Result = { results: { bindings: Record<string, { value: string }>[] } }
  const url = 'https://query.wikidata.org/sparql'
  const { results } = await downloadJson<Result>(url, new URLSearchParams({ query }))
  return results.bindings.map((row) =>
    Object.fromEntries(Object.entries(row).map(([key, { value }]) => [key, value])),
  )
}

/** Finds the one QID for a key. Fails if there is none or more than one: pass these as `known`. */
export function finder(rows: { key: string; item: string }[], known: Record<string, string> = {}) {
  const found = new Map<string, Set<string>>()
  for (const { key, item } of rows) {
    found.set(key, (found.get(key) ?? new Set()).add(item.split('/').pop()!))
  }
  return (key: string): string => {
    if (!key) throw new Error('The code or name to look up is missing. Is the field name right?')
    const qids = known[key] ? [known[key]] : [...(found.get(key) ?? [])]
    if (qids.length !== 1)
      throw new Error(`Wikidata has ${qids.length} items for "${key}": ${qids}`)
    return qids[0]!
  }
}

/** Matches by an official code, such as P440 for German districts. The most reliable way. */
export async function wikidataByCode(property: string, known?: Record<string, string>) {
  const rows = await queryWikidata(`SELECT ?item ?key WHERE {
    ?item p:${property} ?statement. ?statement ps:${property} ?key.
    FILTER NOT EXISTS { ?statement pq:P582 ?end } }`)
  return finder(rows as { key: string; item: string }[], known)
}

/** Matches by German name among the items of a class. Check the result: names can be ambiguous. */
export async function wikidataByName(classId: string, toKey: (label: string) => string) {
  const rows = await queryWikidata(`SELECT ?item ?label WHERE {
    ?item p:P31/ps:P31 wd:${classId}; rdfs:label ?label. FILTER(LANG(?label) = "de") }`)
  return finder(rows.map(({ item, label }) => ({ item: item!, key: toKey(label!) })))
}

export async function wikidataCoords(qids: string[]): Promise<Map<string, Position>> {
  const values = qids.map((qid) => `wd:${qid}`).join(' ')
  const rows = await queryWikidata(
    `SELECT ?item ?point WHERE { VALUES ?item { ${values} } ?item wdt:P625 ?point }`,
  )
  const coords = new Map<string, Position>()
  for (const { item, point } of rows) {
    const qid = item!.split('/').pop()!
    if (coords.has(qid)) throw new Error(`${qid} has several coordinates`)
    coords.set(qid, parsePoint(point!))
  }
  return coords
}

/** Reads coordinates as Wikidata writes them: "Point(13.4 52.5)". */
export function parsePoint(point: string): Position {
  const [lon, lat] = point.match(/-?[\d.]+/g)!.map(Number)
  return roundPosition([lon!, lat!], 5)
}

// --- Geometry ---

/**
 * Runs mapshaper, which simplifies shapes without gaps between neighbours, and returns its output,
 * rounded to this number of decimals. The arguments must not contain an output command.
 */
export function mapshaper(digits: number, ...args: string[]): Feature[] {
  const output = join(temporaryDir, 'output.json')
  rmSync(output, { force: true })
  execFileSync(
    'npx',
    [
      ...['--yes', MAPSHAPER, ...args],
      ...['-o', output, 'format=geojson', `precision=${10 ** -digits}`, 'rfc7946'],
    ],
    { stdio: ['ignore', 'ignore', 'inherit'] },
  )
  const features = existsSync(output) ? readJson<{ features?: Feature[] }>(output).features : []
  if (!features?.length)
    throw new Error(`mapshaper: nothing is left. Check the -filter: ${args.join(' ')}`)
  return features
}

/** Writes input for mapshaper to a temporary file and returns its path. */
export function temporaryGeoJson(name: string, features: Feature[]): string {
  const path = join(temporaryDir, `${name}.json`)
  writeFileSync(path, JSON.stringify({ type: 'FeatureCollection', features }))
  return path
}

export function roundPosition([lon, lat]: Position, digits: number): Position {
  return [Number(lon.toFixed(digits)), Number(lat.toFixed(digits))]
}

// --- Writing ---

/** White or dark text, whichever is readable on this colour. */
export function textColor(color: string): Pick<PackGroup, 'textColor'> {
  return contrast(color, '#ffffff') >= 4.5 ? {} : { textColor: '#111111' }
}

/** Sorts in the alphabetical order of the given language, without depending on the system. */
export function byName(language: string) {
  const { compare } = new Intl.Collator(language, { numeric: true })
  return (a: { name: string }, b: { name: string }) => compare(a.name, b.name)
}

const packFile = (name: string) => new URL(name, packsDir)

/** The IDs of all packs, by file name. */
export function packIds(): string[] {
  return readdirSync(packsDir)
    .filter((name) => name.endsWith('.json'))
    .map((name) => name.slice(0, -'.json'.length))
}

export function readPack(id: string): Pack {
  return readJson(packFile(`${id}.json`))
}

/** The shapes of a pack for the map. None if it has only dots, or no map. */
export function readShapes({ geometry }: Pack): Feature[] {
  return geometry ? readJson<{ features: Feature[] }>(packFile(geometry)).features : []
}

/** How much everyone has to download for the map of a pack, in bytes. */
export const shapesSize = (geometry: string) => gzipSync(readFileSync(packFile(geometry))).length

/** All IDs of items and regions that were ever published, by pack. */
export const readPublishedIds = () => readJson<Record<string, string[]>>(publishedIds)

/** Checks a pack as it is in the files. */
export function checkPackFile(id: string): Report {
  let pack: Pack
  let features: Feature[]
  try {
    pack = readPack(id)
    features = readShapes(pack)
  } catch (error) {
    return { errors: [`Can't read it: ${(error as Error).message}`], warnings: [], unpublished: [] }
  }
  const report = checkPack(pack, features, readPublishedIds()[pack.id])
  if (pack.id !== id) report.errors.unshift(`The file must be named ${pack.id}.json, like its "id"`)
  return report
}

/**
 * Writes a pack, and its geometry if it has any. Refuses if something is wrong, such as shapes that
 * don't belong to an item, or a missing published item.
 */
export function writePack(pack: Pack, features: Feature[] = []) {
  const { errors } = checkPack(pack, features, readPublishedIds()[pack.id])
  if (errors.length) throw new Error(`${pack.id} was not written:\n  ${errors.join('\n  ')}`)
  const json = JSON.stringify(pack, null, 2)
    // One line for coordinates keeps the file readable.
    .replace(/"coords": \[\s+(\S+)\s+(\S+)\s+\]/g, '"coords": [$1 $2]')
  writeFileSync(packFile(`${pack.id}.json`), `${json}\n`)

  if (pack.geometry) {
    const lines = features.map((feature) => JSON.stringify(feature)).join(',\n')
    const collection = `{"type":"FeatureCollection","features":[\n${lines}\n]}\n`
    writeFileSync(packFile(pack.geometry), collection)
  }
  console.log(`${pack.id}: ${pack.items.length} items, ${features.length} features`)
}
