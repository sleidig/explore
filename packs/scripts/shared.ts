// Steps that the pack generators have in common.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import type { Pack, PackGroup } from '../../src/packs/types.ts'

export type Position = [lon: number, lat: number]

export interface Feature {
  type: 'Feature'
  properties: { id: string; kind?: 'line' | 'background'; [key: string]: unknown }
  geometry: { type: string; coordinates: unknown }
}

const MAPSHAPER = 'mapshaper@0.8.23'
const packsDir = new URL('../', import.meta.url)
const publishedIds = new URL('../src/packs/__tests__/published-ids.json', packsDir)
const temporaryDir = mkdtempSync(join(tmpdir(), 'packs-'))
process.on('exit', () => rmSync(temporaryDir, { recursive: true }))
const cacheDir =
  process.env.PACKS_CACHE ?? fileURLToPath(new URL('../node_modules/.cache/packs/', packsDir))

// --- Fetching ---

/** Downloads a file once and returns its path. Delete the cache folder to get newer data. */
export async function download(url: string, body?: URLSearchParams): Promise<string> {
  const key = createHash('sha256')
    .update(`${url} ${body ?? ''}`)
    .digest('hex')
    .slice(0, 16)
  const extension = /\.\w+$/.exec(new URL(url).pathname)?.[0] ?? '.json'
  const path = join(cacheDir, key + extension)
  if (existsSync(path)) return path

  const response = await fetch(url, {
    method: body ? 'POST' : 'GET',
    body,
    headers: {
      'User-Agent': 'checklist-pack-builder/1.0',
      Accept: 'application/json, application/sparql-results+json, */*',
    },
  })
  if (!response.ok) throw new Error(`${response.status} for ${url}`)
  mkdirSync(cacheDir, { recursive: true })
  // Renamed at the end, so that an interrupted download never counts as complete.
  writeFileSync(`${path}.part`, Buffer.from(await response.arrayBuffer()))
  renameSync(`${path}.part`, path)
  return path
}

export async function downloadJson<T>(url: string, body?: URLSearchParams): Promise<T> {
  return readJson(await download(url, body))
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
function finder(rows: { key: string; item: string }[], known: Record<string, string> = {}) {
  const found = new Map<string, Set<string>>()
  for (const { key, item } of rows) {
    found.set(key, (found.get(key) ?? new Set()).add(item.split('/').pop()!))
  }
  return (key: string): string => {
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
    const [lon, lat] = point!.match(/-?[\d.]+/g)!.map(Number)
    coords.set(qid, roundPosition([lon!, lat!], 5))
  }
  return coords
}

// --- Geometry ---

/**
 * Runs mapshaper, which simplifies shapes without gaps between neighbours, and returns its output,
 * rounded to this number of decimals. The arguments must not contain an output command.
 */
export function mapshaper(digits: number, ...args: string[]): Feature[] {
  const output = join(temporaryDir, 'output.json')
  execFileSync(
    'npx',
    [
      ...['--yes', MAPSHAPER, ...args],
      ...['-o', output, 'format=geojson', `precision=${10 ** -digits}`, 'rfc7946'],
    ],
    { stdio: ['ignore', 'ignore', 'inherit'] },
  )
  return readJson<{ features: Feature[] }>(output).features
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
  const [red, green, blue] = [1, 3, 5].map((start) => {
    const value = parseInt(color.slice(start, start + 2), 16) / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  const luminance = 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!
  return 1.05 / (luminance + 0.05) >= 4.5 ? {} : { textColor: '#111111' }
}

/** Sorts in the alphabetical order of the given language, without depending on the system. */
export function byName(language: string) {
  const { compare } = new Intl.Collator(language, { numeric: true })
  return (a: { name: string }, b: { name: string }) => compare(a.name, b.name)
}

export function readPack(id: string): Pack {
  return readJson(new URL(`${id}.json`, packsDir))
}

/** Writes pack and geometry, but only if they belong together and no published item is missing. */
export function writePack(pack: Pack, features: Feature[]) {
  check(pack, features)
  const json = JSON.stringify(pack, null, 2)
    // One line for coordinates keeps the file readable.
    .replace(/"coords": \[\s+(\S+)\s+(\S+)\s+\]/g, '"coords": [$1 $2]')
  writeFileSync(new URL(`${pack.id}.json`, packsDir), `${json}\n`)

  const lines = features.map((feature) => JSON.stringify(feature)).join(',\n')
  const collection = `{"type":"FeatureCollection","features":[\n${lines}\n]}\n`
  writeFileSync(new URL(pack.geometry!, packsDir), collection)
  console.log(`${pack.id}: ${pack.items.length} items, ${features.length} features`)
}

function check(pack: Pack, features: Feature[]) {
  const ids = new Set(pack.items.map((item) => item.id))
  const published = readJson<Record<string, string[]>>(publishedIds)[pack.id] ?? []
  const missing = published.filter((id) => !ids.has(id))
  if (missing.length) {
    throw new Error(`Published items are missing, they must stay as "retired": ${missing}`)
  }
  const expected = features.some(({ properties }) => properties.kind === 'line')
    ? pack.groups!.map((group) => group.id)
    : pack.items.map((item) => item.id)
  const actual = features
    .filter(({ properties }) => properties.kind !== 'background')
    .map(({ properties }) => properties.id)
  if (actual.toSorted().join() !== expected.toSorted().join()) {
    const without = expected.filter((id) => !actual.includes(id))
    const unknown = actual.filter((id) => !expected.includes(id))
    throw new Error(`${pack.id}: without a shape: ${without}. Unknown shapes: ${unknown}`)
  }
}
