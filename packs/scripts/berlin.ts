// Adds QIDs, coordinates and lines to the Berlin packs. Names, groups and their order are curated by
// hand in the pack files. For a station that isn't found by name, add its `wikidata` by hand too.
import { normalise } from '../../src/packs/filter.ts'
import type { Pack } from '../../src/packs/types.ts'
import {
  downloadJson,
  download,
  mapshaper,
  readPack,
  wikidataByName,
  wikidataCoords,
  writePack,
  type Feature,
  type Position,
} from './shared.ts'

const networks = [
  { packId: 'berlin-ubahn', stationClass: 'Q110977120' },
  { packId: 'berlin-sbahn', stationClass: 'Q110977521' },
]
const ringLines = ['s41-42']
/** Platforms are up to 200 m long, and Wikidata may use an entrance or the building. */
const MAX_DISTANCE = 200

const outlineUrl =
  'https://gdi.berlin.de/services/wfs/alkis_land?service=WFS&version=2.0.0&request=GetFeature' +
  '&typeNames=alkis_land:landesgrenze&outputFormat=application/json&srsName=EPSG:4326'

const stationName = (label: string) =>
  normalise(label.replace(/^(S-Bahnhof |U-Bahnhof |Bahnhof |Haltepunkt )?(Berlin[- ])?/, ''))

async function addCoords(pack: Pack, stationClass: string) {
  const find = await wikidataByName(stationClass, stationName)
  for (const item of pack.items) item.wikidata ??= find(normalise(item.name))
  const coords = await wikidataCoords(pack.items.map((item) => item.wikidata!))
  pack.items = pack.items.map(({ id, name, wikidata, ...rest }) => {
    const position = coords.get(wikidata!)
    if (!position) throw new Error(`${wikidata} (${name}) has no coordinates`)
    return { id, name, ...rest, coords: position, wikidata: wikidata! }
  })
}

/** Straight lines from station to station. */
function lines(pack: Pack): Feature[] {
  const coords = new Map(pack.items.map((item) => [item.id, item.coords!]))
  return pack.groups!.map(({ id, items }) => {
    const stops = ringLines.includes(id) ? [...items, items[0]!] : items
    return {
      type: 'Feature',
      properties: { id, kind: 'line' },
      geometry: { type: 'LineString', coordinates: stops.map((stop) => coords.get(stop)!) },
    }
  })
}

function metres([lon1, lat1]: Position, [lon2, lat2]: Position): number {
  const perDegree = 111_200
  const shrink = Math.cos((52.5 * Math.PI) / 180)
  return Math.hypot((lon1 - lon2) * shrink * perDegree, (lat1 - lat2) * perDegree)
}

/** Compares with the stops of the lines in OpenStreetMap. Only for checking, nothing is stored. */
async function compareWithOsm(pack: Pack) {
  interface Element {
    type: string
    id: number
    lon: number
    lat: number
    tags?: { name?: string; ref?: string; railway?: string; station?: string }
    members?: { type: string; ref: number; role: string }[]
  }
  const query = `[out:json][timeout:120];
    area["ISO3166-2"="DE-BE"]["boundary"="administrative"]->.berlin;
    rel(area.berlin)["type"="route"]["route"~"^(subway|light_rail|train)$"]["ref"~"^[US][0-9]+$"]->.routes;
    .routes out body; node(r.routes); out body;
    node(area.berlin)["railway"="station"]; out body;`
  const { elements } = await downloadJson<{ elements: Element[] }>(
    'https://overpass-api.de/api/interpreter',
    new URLSearchParams({ data: query }),
  )
  const nodes = new Map(elements.filter((e) => e.type === 'node').map((node) => [node.id, node]))
  const toKey = (name: string) =>
    normalise(name.replace(/^(S\+U|S|U) |^Berlin[- ]| ?\(Berlin\)/g, '')).replace(/ bahnhof$/, '')
  const prefix = pack.groups![0]!.name[0]!
  const stops = new Map<string, Position[]>()
  for (const route of elements.filter((e) => e.members && e.tags?.ref?.startsWith(prefix))) {
    for (const { type, ref, role } of route.members!) {
      const node = type === 'node' && role.includes('stop') ? nodes.get(ref) : undefined
      if (!node?.tags?.name) continue
      const key = toKey(node.tags.name)
      stops.set(key, [...(stops.get(key) ?? []), [node.lon, node.lat]])
    }
  }
  // Lines under construction lack some stops, but the stations are there.
  for (const { tags, lon, lat } of nodes.values()) {
    if (tags?.railway !== 'station' || (tags.station === 'subway') !== (prefix === 'U')) continue
    const key = toKey(tags.name ?? '')
    if (!stops.has(key)) stops.set(key, [[lon, lat]])
  }
  for (const { name, coords } of pack.items) {
    const key = toKey(name)
    // OpenStreetMap has additions to some names, such as "Magdalenenstraße (…)".
    const positions = stops.get(key) ?? [...stops].find(([stop]) => stop.startsWith(key))?.[1]
    if (!positions) {
      console.warn(`  not in OpenStreetMap: ${name}`)
      continue
    }
    const mean = [0, 1].map(
      (axis) => positions.reduce((sum, p) => sum + p[axis]!, 0) / positions.length,
    )
    const distance = Math.round(metres(coords!, mean as Position))
    if (distance > MAX_DISTANCE) console.warn(`  ${distance} m from OpenStreetMap: ${name}`)
  }
}

const [outline] = mapshaper(
  4,
  await download(outlineUrl),
  ...['-filter-islands', 'min-area=0.1km2'],
  ...['-simplify', 'weighted', 'interval=60'],
)
const background: Feature = {
  type: 'Feature',
  properties: { id: 'berlin', kind: 'background' },
  geometry: outline!.geometry,
}

for (const { packId, stationClass } of networks) {
  const pack = readPack(packId)
  await addCoords(pack, stationClass)
  writePack(pack, [background, ...lines(pack)])
  await compareWithOsm(pack)
}
