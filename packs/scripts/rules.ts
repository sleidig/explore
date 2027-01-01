// The rules for list packs, in one place: used by `packs:check`, when writing a pack, and by the tests.
import { normalise } from '../../src/packs/filter.ts'
import { isQid } from '../../src/packs/subject.ts'
import type { Pack } from '../../src/packs/types.ts'

export type Position = [lon: number, lat: number]

export interface Feature {
  type: 'Feature'
  properties: { id: string; kind?: 'line' | 'background'; [key: string]: unknown }
  geometry: { type: string; coordinates: unknown }
}

export interface Report {
  /** Must be solved before the pack can be used. */
  errors: string[]
  /** May be fine, but have a look. */
  warnings: string[]
  /** IDs of items and regions that aren't recorded as published yet. */
  unpublished: string[]
}

/** The last part of the addresses of the timeline and of recent changes. */
const RESERVED_IDS = ['timeline', 'changes']
/** White on the official colours of some Berlin lines has only 2.6. Good text has 4.5 or more. */
const MIN_CONTRAST = 2.5

export { isQid }

/** An ID made of a name, e.g. "Rüdesheimer Platz" → "rudesheimer-platz". */
export const slug = (name: string) => normalise(name).replaceAll(' ', '-')

/** The IDs that ticks and notes refer to. They must stay forever. */
export const permanentIds = ({ items, regions = [] }: Pick<Pack, 'items' | 'regions'>) =>
  [...items, ...regions].map(({ id }) => id)

/** Checks a pack with its shapes (if it has any) and the IDs that were published before. */
export function checkPack(pack: Pack, features: Feature[], published: string[] = []): Report {
  const parts = [pack, ...(pack.groups ?? []), ...(pack.regions ?? [])]
  if (!parts.every(({ items }) => Array.isArray(items))) {
    const errors = ['"items" is missing in the pack, a group or a region']
    return { errors, warnings: [], unpublished: [] }
  }
  const ids = permanentIds(pack)
  return {
    errors: [
      ...checkFields(pack),
      ...checkItems(pack),
      ...checkGroups(pack),
      ...checkPages(pack),
      ...checkShapes(pack, features),
      ...problem(
        published.filter((id) => !ids.includes(id)),
        'These IDs were published and must stay, or their ticks and notes are lost. Put them back, items with "retired": true',
      ),
    ],
    warnings: findDoubts(pack, features),
    unpublished: ids.filter((id) => !published.includes(id)),
  }
}

function checkFields({ id, version, title, asOf }: Pack): string[] {
  const errors: string[] = []
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) {
    errors.push(`The pack ID "${id}" may only have a-z, 0-9 and single hyphens`)
  }
  if (RESERVED_IDS.includes(id)) {
    errors.push(`The pack ID "${id}" is taken by a page of the app. Choose another one`)
  }
  if (!Number.isInteger(version) || version < 1) errors.push('"version" must be 1, 2, 3 …')
  if (!title?.trim()) errors.push('"title" is missing')
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(asOf)) {
    errors.push('"asOf" must be the month when the data was last verified, e.g. "2027-01"')
  }
  return errors
}

function checkItems({ items }: Pack): string[] {
  const ids = items.map((item) => item.id)
  const qids = items.flatMap(({ wikidata }) => wikidata ?? [])
  return [
    ...(items.length ? [] : ['The pack has no items']),
    ...problem(duplicates(ids), 'These IDs are used for several items'),
    ...problem(
      ids.filter((id) => !id || (!isQid(id) && id !== slug(id))),
      'These are no item IDs. Use a Wikidata QID (Q and a number), or a slug such as "alte-post"',
    ),
    ...problem(
      items.filter((item) => !item.name?.trim()).map((item) => item.id),
      'These items have no name',
    ),
    ...problem(
      qids.filter((qid) => !isQid(qid)),
      'These are no Wikidata QIDs, which are a Q and a number',
    ),
    ...problem(
      duplicates(qids),
      'Several items have the same "wikidata". Find the right one for each',
    ),
    ...problem(
      items.filter(({ coords }) => coords && !isPosition(coords)).map((item) => item.id),
      'These items have impossible "coords". Write [longitude, latitude] in degrees',
    ),
  ]
}

function checkGroups({ items, groups = [] }: Pack): string[] {
  const ids = new Set(items.map((item) => item.id))
  return [
    ...problem(
      duplicates(groups.map((group) => group.id)),
      'These IDs are used for several groups',
    ),
    ...groups.flatMap((group) => [
      ...problem(duplicates(group.items), `Group "${group.id}" lists these items more than once`),
      ...problem(
        group.items.filter((id) => !ids.has(id)),
        `Group "${group.id}" refers to items that don't exist`,
      ),
      ...problem(
        [group.color, group.textColor].filter((color) => color !== undefined && !isColor(color)),
        `Group "${group.id}" has wrong colours. Write them like #1D4ED8`,
      ),
    ]),
  ]
}

/** Topics and regions: what notes and the list with regions need. */
function checkPages({ items, groups = [], topics = [], regions = [] }: Pack): string[] {
  const itemIds = items.map((item) => item.id)
  const topicIds = topics.map((topic) => topic.id)
  const regionIds = regions.map((region) => region.id)
  const grouped = regions.flatMap((region) => region.items)
  const groupsWith = (ids: string[]) =>
    groups.filter((group) => ids.some((id) => group.items.includes(id))).length
  return [
    ...(regions.length && !topics.length
      ? ['"regions" need "topics", as they only exist for notes and links']
      : []),
    ...problem(
      [...topicIds, ...regionIds].filter((id) => !id || id !== slug(id)),
      'These are no IDs for topics or regions. Use a slug such as "north-africa"',
    ),
    ...problem(
      [...topics, ...regions].filter(({ name }) => !name?.trim()).map(({ id }) => id),
      'These topics or regions have no name',
    ),
    ...problem(duplicates(topicIds), 'These IDs are used for several topics'),
    ...problem(duplicates(topics.map(({ name }) => slug(name ?? ''))), 'Several topics are named'),
    ...problem(duplicates(regionIds), 'These IDs are used for several regions'),
    ...problem(
      regionIds.filter((id) => itemIds.includes(id)),
      'These IDs are used for a region and an item. Notes could not tell them apart',
    ),
    ...problem(
      regions.flatMap(({ wikidata }) =>
        wikidata === undefined || isQid(wikidata) ? [] : wikidata,
      ),
      'These regions have a wrong "wikidata", which is a Q and a number',
    ),
    ...problem(duplicates(grouped), 'These items are in a region more than once'),
    ...problem(
      grouped.filter((id) => !itemIds.includes(id)),
      "Regions refer to items that don't exist",
    ),
    // The list shows groups, in them regions, and in them items.
    ...problem(
      regions.length ? itemIds.filter((id) => groupsWith([id]) !== 1) : [],
      'With regions, every item has to be in exactly one group. These are not',
    ),
    ...problem(
      regions.filter((region) => groupsWith(region.items) > 1).map(({ id }) => id),
      'These regions are in several groups',
    ),
  ]
}

/** What the shapes stand for follows from their `kind`: areas are items, lines are groups. */
function checkShapes(pack: Pack, features: Feature[]): string[] {
  if (!pack.geometry) return features.length ? ['There are shapes, but "geometry" is missing'] : []
  const errors: string[] = []
  if (!features.length) errors.push('The file with the shapes is empty')
  if (!pack.attribution?.trim()) {
    errors.push('"attribution" is missing: name the source of the shapes')
  }
  const label = ({ properties }: Feature) => `${properties?.kind ?? 'area'} ${properties?.id}`
  errors.push(
    ...problem(
      features.filter((feature) => !hasRightType(feature)).map(label),
      'These shapes have a wrong type. Areas and background are (Multi)Polygon, lines are (Multi)LineString with "kind": "line"',
    ),
    ...problem(
      features.filter((feature) => positions(feature).length < 2).map(label),
      'These shapes are empty',
    ),
    ...problem(
      features.filter((feature) => !positions(feature).every(isPosition)).map(label),
      'These shapes have impossible positions. Convert them to longitude and latitude in degrees (WGS 84)',
    ),
  )

  const idsOf = (kind?: string) =>
    features.filter(({ properties }) => properties?.kind === kind).map((f) => f.properties?.id)
  const [areas, lines] = [idsOf(), idsOf('line')]
  const groupIds = (pack.groups ?? []).map((group) => group.id)
  const itemIds = pack.items.map((item) => item.id)
  /** What no longer exists may be missing in new sources. */
  const current = pack.items.filter((item) => !item.retired)
  errors.push(
    ...problem(duplicates(areas), 'These items have several areas. Make one MultiPolygon of them'),
    ...problem(
      duplicates(lines),
      'These groups have several lines. Make one MultiLineString of them',
    ),
  )
  if (lines.length) {
    errors.push(
      ...problem(
        areas,
        'A map has either areas or lines. Change these areas to "kind": "background"',
      ),
      ...problem(
        lines.filter((id) => !groupIds.includes(id)),
        'These lines have no group of the same ID',
      ),
      ...problem(
        groupIds.filter((id) => !lines.includes(id)),
        'These groups have no line',
      ),
      ...problem(
        current.filter((item) => !item.coords).map((item) => item.id),
        'These items have no "coords". With lines on the map, every item needs them',
      ),
    )
  } else if (areas.length) {
    errors.push(
      ...problem(
        areas.filter((id) => !itemIds.includes(id)),
        'These areas have no item of the same ID. For other land, use "kind": "background"',
      ),
      ...problem(
        current.filter((item) => !areas.includes(item.id)).map((item) => item.id),
        'These items have no area',
      ),
    )
  } else if (!current.some((item) => item.coords)) {
    errors.push('The map has only a background: give the items "coords", or remove "geometry"')
  }
  return errors
}

function findDoubts({ items, groups = [], regions = [] }: Pack, features: Feature[]): string[] {
  const current = items.filter((item) => !item.retired)
  const hasAreas = features.some(({ properties }) => properties?.kind === undefined)
  const withoutCoords = current.filter((item) => !item.coords)
  const grouped = new Set(groups.flatMap((group) => group.items))
  const inRegion = new Set(regions.flatMap((region) => region.items))
  const needsCoords = !hasAreas && (features.length > 0 || withoutCoords.length < current.length)
  return [
    ...problem(
      duplicates(current.map((item) => item.name)),
      'Several items have the same name. Add something to tell them apart, such as the place',
    ),
    ...problem(
      needsCoords ? withoutCoords.map((item) => item.name) : [],
      'These items have no "coords", so they are in the list, but not on the map',
    ),
    ...problem(
      groups.length ? current.filter(({ id }) => !grouped.has(id)).map((item) => item.name) : [],
      'These items are in no group',
    ),
    ...problem(
      regions.length ? current.filter(({ id }) => !inRegion.has(id)).map((item) => item.name) : [],
      'These items are in no region',
    ),
    ...groups.flatMap(({ id, color, textColor = '#ffffff' }) => {
      if (!color || !isColor(color) || !isColor(textColor)) return []
      const ratio = contrast(color, textColor)
      if (ratio >= MIN_CONTRAST) return []
      const advice = textColor === '#ffffff' ? 'Add "textColor": "#111111"' : 'Change "textColor"'
      return [`Group "${id}" is hard to read (contrast ${ratio.toFixed(1)}). ${advice}`]
    }),
  ]
}

// --- Helpers ---

const MAX_EXAMPLES = 10

/** One message for all values with the same problem, or none. */
function problem(values: (string | undefined)[], text: string): string[] {
  if (!values.length) return []
  const shown = values.slice(0, MAX_EXAMPLES).join(', ')
  const more = values.length > MAX_EXAMPLES ? ` and ${values.length - MAX_EXAMPLES} more` : ''
  return [`${text}: ${shown}${more}`]
}

function duplicates(values: string[]): string[] {
  return [...new Set(values.filter((value, index) => values.indexOf(value) !== index))]
}

function hasRightType({ properties, geometry }: Feature): boolean {
  const type = geometry?.type.replace('Multi', '')
  if (properties?.kind === 'line') return type === 'LineString'
  return [undefined, 'background'].includes(properties?.kind) && type === 'Polygon'
}

/** All corners of a shape in one list. */
export function positions({ geometry }: Feature): Position[] {
  const depth = { LineString: 0, MultiLineString: 1, Polygon: 1, MultiPolygon: 2 }[geometry?.type]
  return depth === undefined ? [] : ((geometry.coordinates as unknown[]).flat(depth) as Position[])
}

export function isPosition(value: unknown): boolean {
  if (!Array.isArray(value) || value.length !== 2 || !value.every(Number.isFinite)) return false
  const [lon, lat] = value
  return Math.abs(lon) <= 180 && Math.abs(lat) <= 90
}

const isColor = (text: string) => /^#[0-9a-f]{6}$/i.test(text)

/** From 1 (the same) to 21 (black on white), as defined by the WCAG. */
export function contrast(color1: string, color2: string): number {
  const luminance = (color: string) => {
    const [red, green, blue] = [1, 3, 5].map((start) => {
      const value = parseInt(color.slice(start, start + 2), 16) / 255
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!
  }
  const [dark, light] = [luminance(color1), luminance(color2)].sort((a, b) => a - b)
  return (light! + 0.05) / (dark! + 0.05)
}
