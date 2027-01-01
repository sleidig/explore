export interface PackItem {
  id: string
  name: string
  /** Shown as a dot on the map: stations, and areas that are too small to tap. */
  coords?: [lon: number, lat: number]
  wikidata?: string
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
  items: PackItem[]
}
