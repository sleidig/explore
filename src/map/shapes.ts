import type { Feature, FeatureCollection, LineString, MultiLineString } from 'geojson'
import type { MultiPolygon, Polygon } from 'geojson'
import type { Pack } from '@/packs/types'

export type AreaFeature = Feature<Polygon | MultiPolygon, ShapeProperties>
export type LineFeature = Feature<LineString | MultiLineString, ShapeProperties>

interface ShapeProperties {
  /** Item ID for areas, group ID for lines. */
  id: string
  kind?: 'line' | 'background'
}

export interface Shapes {
  areas: AreaFeature[]
  lines: LineFeature[]
  background: AreaFeature[]
}

// As text in a script: this way every web host compresses it, and it's cached like all other code.
// (@packs is packs/, except in the browser tests, see vite.config.ts.)
const files = import.meta.glob<string>('@packs/*.geojson', { query: '?raw', import: 'default' })

export function hasMap(pack: Pack): boolean {
  return !!pack.geometry || pack.items.some((item) => item.coords)
}

/** Loads the shapes of a pack. A pack can also have only dots, and no shapes. */
export async function loadShapes(pack: Pack): Promise<Shapes> {
  if (!pack.geometry) return sortShapes([])
  const load = Object.entries(files).find(([path]) => path.endsWith(`/${pack.geometry}`))?.[1]
  if (!load) throw new Error(`Missing file: ${pack.geometry}`)
  return sortShapes((JSON.parse(await load()) as FeatureCollection).features)
}

export function sortShapes(features: Feature[]): Shapes {
  const ofKind = (kind: ShapeProperties['kind']) =>
    features.filter((feature) => feature.properties?.kind === kind)
  return {
    areas: ofKind(undefined) as AreaFeature[],
    lines: ofKind('line') as LineFeature[],
    background: ofKind('background') as AreaFeature[],
  }
}
