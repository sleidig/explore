// Countries of the world, from Natural Earth (public domain).
import type { Pack } from '../../src/packs/types.ts'
import {
  byName,
  downloadJson,
  mapshaper,
  roundPosition,
  temporaryGeoJson,
  textColor,
  writePack,
  type Feature,
} from './shared.ts'

interface Properties {
  ADM0_A3: string
  ADMIN: string
  SOVEREIGNT: string
  NAME_EN: string
  BRK_NAME: string
  WIKIDATAID: string
  CONTINENT: string
  SUBREGION: string
}
interface Source {
  features: { type: 'Feature'; properties: Properties; geometry: Feature['geometry'] }[]
}

// A fixed version, so that the result stays the same.
const source = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/'

/** The groups of the pack: change only this to group the countries differently. */
const groups = [
  { id: 'africa', name: 'Africa', color: '#B45309' },
  { id: 'asia', name: 'Asia', color: '#BE123C' },
  { id: 'europe', name: 'Europe', color: '#1D4ED8' },
  { id: 'north-america', name: 'North America', color: '#15803D' },
  { id: 'oceania', name: 'Oceania', color: '#0E7490' },
  { id: 'south-america', name: 'South America', color: '#7E22CE' },
]
function groupOf({ CONTINENT, SUBREGION }: Properties): string {
  // Natural Earth has island states in the Indian Ocean on no continent, but in a UN subregion.
  const name = CONTINENT.startsWith('Seven seas') ? SUBREGION : CONTINENT
  return groups.find((group) => name.endsWith(group.name))!.id
}

/** Common names where Natural Earth has long or outdated ones. */
const names: Record<string, string> = {
  CHN: 'China',
  USA: 'United States',
  BHS: 'Bahamas',
  GMB: 'Gambia',
  FSM: 'Micronesia',
  TLS: 'Timor-Leste',
}

/** Areas that Natural Earth has as countries of their own, and where they belong here. */
const partOf: Record<string, string> = {
  HKG: 'CHN',
  MAC: 'CHN',
  ALD: 'FIN',
  SOL: 'SOM',
  CYN: 'CYP',
}
/** Areas that Natural Earth gives to who controls them, but the UN doesn't. */
const claims: Record<string, string> = { Crimea: 'UKR', 'Golan Heights': 'SYR', 'W. Sahara': 'SAH' }
/** Land without an item: not a country, or of unsettled status. */
const notListed = ['ATA', 'SAH']
/** Listed although Natural Earth doesn't have it as sovereign. */
const alsoListed = ['PSX']

const BACKGROUND = 'other-land'
/** Smaller countries (in km²) also get a dot. */
const SMALL = 10_000

const { features } = await downloadJson<Source>(`${source}ne_50m_admin_0_countries.geojson`)
const disputed = await downloadJson<Source>(
  `${source}ne_50m_admin_0_breakaway_disputed_areas.geojson`,
)

const countries = features
  .map(({ properties }) => properties)
  .filter(({ ADM0_A3, ADMIN, SOVEREIGNT }) => {
    if (ADM0_A3 in partOf || notListed.includes(ADM0_A3)) return false
    return ADMIN === SOVEREIGNT || alsoListed.includes(ADM0_A3)
  })
  .map((properties) => ({
    id: properties.WIKIDATAID,
    code: properties.ADM0_A3,
    name: names[properties.ADM0_A3] ?? properties.NAME_EN,
    group: groupOf(properties),
  }))
  .sort(byName('en'))
const idByCode = new Map(countries.map(({ code, id }) => [code, id]))
const ownerId = (code: string) => idByCode.get(partOf[code] ?? code) ?? BACKGROUND

const land = temporaryGeoJson(
  'countries',
  features.map(({ geometry, properties }) => ({
    type: 'Feature',
    properties: { id: '', owner: ownerId(properties.ADM0_A3) },
    geometry,
  })),
)
const moved = temporaryGeoJson(
  'claims',
  disputed.features
    .filter(({ properties }) => properties.BRK_NAME in claims)
    .map(({ geometry, properties }) => {
      const id = ownerId(claims[properties.BRK_NAME]!)
      return { type: 'Feature', properties: { id: '', claim: id }, geometry }
    }),
)
const shapes = mapshaper(
  3,
  ...['-i', land, moved, 'combine-files', '-union', 'target=countries,claims', 'name=all'],
  // Without a filter, the union has enclosed waters such as the Caspian Sea too.
  ...['-each', 'id = claim || owner', '-filter', '!!id', '-dissolve', 'id'],
  ...['-each', 'km2 = this.area / 1e6, x = this.innerX, y = this.innerY'],
  // Few details for land that only serves as background, above all Antarctica.
  ...['-simplify', 'weighted', 'keep-shapes', 'variable'],
  ...[`percentage=id == "${BACKGROUND}" ? "3%" : "18%"`, '-clean'],
)

const coords = new Map(
  shapes
    .filter(({ properties }) => (properties.km2 as number) < SMALL)
    .map(({ properties: { id, x, y } }) => [id, roundPosition([x as number, y as number], 3)]),
)
const pack: Pack = {
  id: 'countries',
  version: 1,
  title: 'Countries of the world',
  description: `${countries.length} countries by continent`,
  asOf: '2027-01',
  notes: [
    'The 193 members of the United Nations, its 2 observer states (Vatican City and Palestine), Taiwan and Kosovo. The selection is not a statement about the status of any territory.',
    'Each country is on one continent only, following the United Nations’ regions: Russia is in Europe, Turkey and Cyprus are in Asia.',
    'Overseas territories such as Greenland or Puerto Rico are grey on the map and don’t count. Overseas regions that are part of a country, such as French Guiana, do.',
  ],
  geometry: 'countries.geojson',
  attribution: 'Made with Natural Earth.',
  groups: groups.map((group) => ({
    ...group,
    ...textColor(group.color),
    items: countries.filter((country) => country.group === group.id).map(({ id }) => id),
  })),
  items: countries.map(({ id, name }) => ({
    id,
    name,
    ...(coords.has(id) && { coords: coords.get(id) }),
  })),
}
writePack(
  pack,
  shapes.map(({ geometry, properties: { id } }) => ({
    type: 'Feature',
    properties: id === BACKGROUND ? { id, kind: 'background' } : { id },
    geometry,
  })),
)
