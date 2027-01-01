export interface PackItem {
  id: string
  name: string
  /** Shown as a dot on the map: stations, and areas that are too small to tap. */
  coords?: [lon: number, lat: number]
  /** QID, if the ID is none, or if another one leads to better pages. */
  wikidata?: string
  /** Wikivoyage has no page for it, so there is no link. */
  noWikivoyage?: boolean
  /** No longer exists: not counted, but old progress still resolves. */
  retired?: boolean
}

export interface PackGroup {
  id: string
  name: string
  color?: string
  textColor?: string
  /** Item IDs in route order. */
  items: string[]
}

/** What people write notes about, for every item and region of the pack. */
export interface PackTopic {
  id: string
  name: string
  hint?: string
}

/** Several items that also have a page together. An item is in one region at most. */
export interface PackRegion {
  /** As permanent as item IDs, and different from all of them: notes refer to both. */
  id: string
  name: string
  wikidata?: string
  noWikivoyage?: boolean
  items: string[]
}

export interface Pack {
  id: string
  version: number
  title: string
  description: string
  asOf: string
  notes?: string[]
  /** GeoJSON file in packs/ with areas, lines or a background for the map. */
  geometry?: string
  /** Credit for the data sources, shown with the map and the notes. */
  attribution?: string
  groups?: PackGroup[]
  /** With topics, every item has a page for notes. */
  topics?: PackTopic[]
  regions?: PackRegion[]
  items: PackItem[]
}
