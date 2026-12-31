export interface PackItem {
  id: string
  name: string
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
  groups?: PackGroup[]
  items: PackItem[]
}
