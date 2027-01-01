import type { Position } from 'geojson'
import type { Pack } from '@/packs/types'
import { boxAround, type Box } from './box'
import type { AreaFeature } from './shapes'

/** What the map has to know about an item. */
export interface Place {
  id: string
  name: string
  /** Where to put the dot and the name. */
  point: Position
  /** Items with coordinates get a dot: stations, and countries that are too small to hit. */
  hasDot: boolean
  /** In square degrees, to compare places. */
  size: number
  /** What to show when going to this place. */
  box: Box
}

/** All items that can be shown, in pack order. */
export function findPlaces(pack: Pack, areas: AreaFeature[]): Place[] {
  const areaById = new Map(areas.map((area) => [area.properties.id, area]))
  return pack.items.flatMap(({ id, name, coords }) => {
    const area = areaById.get(id)
    const part = area && mainPart(area)
    const point = coords ?? (part && pointInside(part))
    if (!point) return []
    const box = boxAround(part?.[0] ?? [point])
    return { id, name, point, hasDot: !!coords, size: sizeOf(box), box }
  })
}

/** An outline, followed by the holes in it. */
type Rings = Position[][]

/** The largest part. With its overseas regions, the box of France would be huge. */
function mainPart({ geometry }: AreaFeature): Rings {
  const parts = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates
  const sizes = parts.map(([outline = []]) => sizeOf(boxAround(outline)))
  return parts[sizes.indexOf(Math.max(...sizes))] ?? []
}

const sizeOf = ([west, south, east, north]: Box) => (east - west) * (north - south)

/** A point for the name: halfway up the area, in the middle of its widest stretch there. */
export function pointInside(rings: Rings): Position | undefined {
  const [, south, , north] = boxAround(rings[0] ?? [])
  const lat = (south + north) / 2
  const crossings = rings.flatMap((ring) => longitudesAt(lat, ring)).sort((a, b) => a - b)
  let best: { width: number; lon: number } | undefined
  // Every other stretch between the crossings is outside, or in a hole.
  for (let i = 0; i + 1 < crossings.length; i += 2) {
    const [from, to] = [crossings[i]!, crossings[i + 1]!]
    if (!best || to - from > best.width) best = { width: to - from, lon: (from + to) / 2 }
  }
  return best && [best.lon, lat]
}

/** Where a closed line crosses a latitude. */
function longitudesAt(lat: number, ring: Position[]): number[] {
  return ring.slice(1).flatMap((end, i) => {
    const [lon1, lat1] = ring[i] as [number, number]
    const [lon2, lat2] = end as [number, number]
    if (lat1 > lat === lat2 > lat) return []
    return lon1 + ((lat - lat1) / (lat2 - lat1)) * (lon2 - lon1)
  })
}
