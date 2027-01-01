// German states and districts, from the official boundaries (BKG) and matched to Wikidata.
import {
  byName,
  download,
  mapshaper,
  textColor,
  wikidataByCode,
  writePack,
  type Feature,
} from './shared.ts'

// A fixed state of the boundaries, here 1 January 2026. For a newer one, see the folder for its year.
const source =
  'https://daten.gdz.bkg.bund.de/produkte/vg/vg2500/2025/vg2500_01-01-2026.utm32s.shape.zip'
const attribution =
  '© BKG (2027) dl-de/by-2-0 (https://www.govdata.de/dl-de/by-2-0), simplified. Federal Agency for Cartography and Geodesy: https://www.bkg.bund.de. Data sources: https://sgx.geodatenzentrum.de/web_public/gdz/datenquellen/datenquellen_vg_nuts.pdf'
const asOf = '2027-01'

/** By official code (AGS), which is also how the codes of districts start. */
const states: Record<string, { id: string; color: string }> = {
  '01': { id: 'Q1194', color: '#1E6091' }, // Schleswig-Holstein
  '02': { id: 'Q1055', color: '#C1121F' }, // Hamburg
  '03': { id: 'Q1197', color: '#B45309' }, // Niedersachsen
  '04': { id: 'Q1209', color: '#9F1239' }, // Bremen
  '05': { id: 'Q1198', color: '#15803D' }, // Nordrhein-Westfalen
  '06': { id: 'Q1199', color: '#6D28D9' }, // Hessen
  '07': { id: 'Q1200', color: '#0F766E' }, // Rheinland-Pfalz
  '08': { id: 'Q985', color: '#F2C14E' }, // Baden-Württemberg
  '09': { id: 'Q980', color: '#2563EB' }, // Bayern
  '10': { id: 'Q1201', color: '#A21CAF' }, // Saarland
  '11': { id: 'Q64', color: '#3F3F46' }, // Berlin
  '12': { id: 'Q1208', color: '#7F1D1D' }, // Brandenburg
  '13': { id: 'Q1196', color: '#67C3D0' }, // Mecklenburg-Vorpommern
  '14': { id: 'Q1202', color: '#9BC53D' }, // Sachsen
  '15': { id: 'Q1206', color: '#78540A' }, // Sachsen-Anhalt
  '16': { id: 'Q1205', color: '#E58FB1' }, // Thüringen
}

/** Not in Wikidata's list of district codes yet: an independent city since 2026. */
const knownQids = { '06415': 'Q3802' } // Hanau

/** Written out instead of the official abbreviation, or to tell them from a neighbour. */
const names: Record<string, string> = {
  '03403': 'Oldenburg',
  '06438': 'Offenbach (Landkreis)',
  '09183': 'Mühldorf am Inn',
  '09186': 'Pfaffenhofen an der Ilm',
  '09363': 'Weiden in der Oberpfalz',
  '09373': 'Neumarkt in der Oberpfalz',
  '09374': 'Neustadt an der Waldnaab',
  '09479': 'Wunsiedel im Fichtelgebirge',
  '09575': 'Neustadt an der Aisch-Bad Windsheim',
  '09773': 'Dillingen an der Donau',
}

interface Area {
  code: string
  name: string
  isCity: boolean
  geometry: Feature['geometry']
}

/** Land areas of one layer. GF 9 is land, other values are water. */
async function areas(layer: string, percentage: string): Promise<Area[]> {
  const shapes = mapshaper(
    3,
    ...[await download(source), '-target', layer, '-filter', 'GF == 9', '-proj', 'wgs84'],
    ...['-simplify', 'weighted', 'keep-shapes', percentage, '-clean'],
  )
  return shapes.map(({ geometry, properties }) => {
    const { AGS, GEN, BEZ } = properties as unknown as Record<string, string>
    return {
      code: AGS!,
      name: names[AGS!] ?? GEN!,
      isCity: /stadt|Stadt/.test(BEZ!),
      geometry,
    }
  })
}

const feature = (id: string, geometry: Feature['geometry']): Feature => ({
  type: 'Feature',
  properties: { id },
  geometry,
})

const stateAreas = (await areas('VG2500_LAN', '35%')).sort(byName('de'))
writePack(
  {
    id: 'german-states',
    version: 1,
    title: 'German states',
    description: `The ${stateAreas.length} federal states of Germany`,
    asOf,
    geometry: 'german-states.geojson',
    attribution,
    items: stateAreas.map(({ code, name }) => ({ id: states[code]!.id, name })),
  },
  stateAreas.map(({ code, geometry }) => feature(states[code]!.id, geometry)),
)

const qidByCode = await wikidataByCode('P440', knownQids)
const allDistricts = await areas('VG2500_KRS', '30%')
const districts = allDistricts
  .map(({ code, name, isCity, geometry }) => {
    const shared = allDistricts.some((other) => other.name === name && other.code !== code)
    const suffix = isCity ? ' (Stadt)' : ' (Landkreis)'
    return { code, id: qidByCode(code), name: shared ? name + suffix : name, isCity, geometry }
  })
  .sort(byName('de'))
const cities = districts.filter(({ isCity }) => isCity).length

writePack(
  {
    id: 'german-districts',
    version: 1,
    title: 'German districts',
    description: `All ${districts.length} districts of Germany: ${districts.length - cities} Landkreise and ${cities} kreisfreie Städte`,
    asOf,
    notes: [
      'Boundaries and names as of 1 January 2026, including Hanau, which left the Main-Kinzig-Kreis on that day.',
      'Where a city and its surrounding district have the same name, “(Stadt)” or “(Landkreis)” is added.',
    ],
    geometry: 'german-districts.geojson',
    attribution,
    groups: stateAreas.map(({ code, name }) => {
      const { color } = states[code]!
      const items = districts.filter((district) => district.code.startsWith(code))
      return {
        id: states[code]!.id,
        name,
        color,
        ...textColor(color),
        items: items.map(({ id }) => id),
      }
    }),
    items: districts.map(({ id, name }) => ({ id, name })),
  },
  districts.map(({ id, geometry }) => feature(id, geometry)),
)
